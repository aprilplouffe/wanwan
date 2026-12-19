// ai-workspace-regex-transfer.js — 知屿/织梦公共正则规则导入导出文件处理模块 (Phase 9.1 导出 + Phase 9.2 导入校验与冲突处理)
(function(global) {
  'use strict';

  var EXPORT_FORMAT = 'ai-workspace-regex';
  var EXPORT_SCHEMA_VERSION = 2; // 导出文件格式版本（v2 正式包含 aiOutput/binding/localCss/localCssEnabled/useGlobalCss；兼容导入 v1/v2）
  var SUPPORTED_IMPORT_SCHEMA_VERSIONS = [1, 2];

  // 12-F8 全局 CSS 与样式库独立传输协议
  var CSS_EXPORT_FORMAT = 'ai-workspace-regex-css';
  var CSS_EXPORT_SCHEMA_VERSION = 1;
  var CSS_SUPPORTED_IMPORT_VERSIONS = [1];
  var CSS_EXPORT_TYPES = ['single', 'enabled_collection', 'library'];

  var LIMITS = {
    MAX_EXPORT_RULES: 500,
    MAX_SINGLE_RULE_BYTES: 524288,   // 512 KiB UTF-8
    MAX_EXPORT_FILE_BYTES: 5242880,  // 5 MiB UTF-8
    MIN_EXPORT_COOLDOWN_MS: 450,
    // Phase 9.2 导入限制（大于等于 9.1 导出上限，确保合法导出文件均可重新导入）
    MAX_IMPORT_FILE_BYTES: 10485760, // 10 MiB
    MAX_IMPORT_RULES: 500,
    MAX_RULE_NAME_LEN: 160,
    MAX_DESCRIPTION_LEN: 4000,
    MAX_TARGET_LEN: 16384,
    MAX_PATTERN_LEN: 16384,
    MAX_FLAGS_LEN: 16,
    MAX_REPLACEMENT_LEN: 131072,
    MAX_LOCAL_CSS_LEN: 32768,
    MAX_AI_TEMPLATE_LEN: 16384,
    MAX_AI_TIMING_CONDITION_LEN: 1000,
    MAX_AI_REQUIREMENTS_LEN: 4000,
    MAX_AI_CONSTRAINTS_LEN: 4000,
    MAX_AI_CUSTOM_INSTRUCTION_LEN: 8000,
    MAX_AI_OUTPUT_GROUP_LEN: 120,
    MAX_AI_INITIAL_STATE_LEN: 8000,
    MAX_TOOL_OPTION_DEPTH: 4,
    MAX_TOOL_OPTION_ARRAY_LEN: 200,
    MAX_TOOL_OPTION_STRING_LEN: 16384,
    MAX_CAPTURES_COUNT: 64,
    // 12-F8 CSS 传输限制
    MAX_CSS_EXPORT_FILE_BYTES: 5242880,  // 5 MiB UTF-8
    MAX_CSS_IMPORT_FILE_BYTES: 10485760, // 10 MiB UTF-8
    MAX_CSS_LEN: 32768,
    MAX_CSS_RULES: 400,
    MAX_CSS_LIBRARY_STYLES: 100,
    MAX_CSS_STYLE_NAME_LEN: 64,
    MAX_CSS_STYLE_DESC_LEN: 200
  };

  var VALID_AI_TIMINGS = {
    replyStart: true,
    replyEnd: true,
    condition: true,
    greetingOnly: true,
    custom: true
  };

  var ALLOWED_AI_OUTPUT_KEYS = {
    enabled: true,
    template: true,
    timing: true,
    timingCondition: true,
    requirements: true,
    constraints: true,
    customInstruction: true,
    instructionMode: true,
    outputGroup: true,
    initialStateExample: true,
    revision: true,
    schemaVersion: true
  };

  var GLOBAL_CSS_DEPENDENCY_NOTICE = '该正则配置为应用全局 CSS。如组件依赖额外的全局样式，请同时导出对应 CSS 样式。';

  var VALID_CATEGORIES = {
    component: true,
    symbol: true,
    textStyle: true,
    filter: true
  };

  // 严格导出/导入白名单字段（不包含 id、scope、createdAt、updatedAt、记录内部 schemaVersion、测试/预览临时态）
  var EXPORT_RULE_WHITELIST = [
    'name',
    'description',
    'mode',
    'category',
    'target',
    'pattern',
    'flags',
    'replacement',
    'enabled',
    'userVisible',
    'order',
    'toolOptions',
    'captures',
    'binding',
    'aiOutput',
    'localCss',
    'localCssEnabled',
    'useGlobalCss'
  ];

  var ALLOWED_IMPORT_KEYS_MAP = {};
  for (var _wk = 0; _wk < EXPORT_RULE_WHITELIST.length; _wk++) {
    ALLOWED_IMPORT_KEYS_MAP[EXPORT_RULE_WHITELIST[_wk]] = true;
  }

  var DANGEROUS_KEYS = {
    '__proto__': true,
    'constructor': true,
    'prototype': true
  };

  var _activeExportLocks = {};
  var _lastExportTimestamps = {};

  function createTransferError(code, message, extra) {
    var err = new Error(message || '正则传输操作失败');
    err.code = code || 'TRANSFER_ERROR';
    if (extra && typeof extra === 'object') {
      var keys = Object.keys(extra);
      for (var i = 0; i < keys.length; i++) {
        err[keys[i]] = extra[keys[i]];
      }
    }
    return err;
  }

  function validateScopeStrict(scope) {
    var clean = String(scope == null ? '' : scope).trim();
    if (clean !== 'zhiyu' && clean !== 'dream') {
      throw createTransferError('INVALID_SCOPE', '非法的业务作用域，仅支持知屿(zhiyu)或织梦(dream)');
    }
    return clean;
  }

  function getScopeLabel(scope) {
    return validateScopeStrict(scope) === 'dream' ? '织梦' : '知屿';
  }

  function hasOwn(obj, key) {
    return Object.prototype.hasOwnProperty.call(obj, key);
  }

  function hasForbiddenProtoKeyOnSelf(obj) {
    if (!obj || typeof obj !== 'object') return null;
    if (hasOwn(obj, '__proto__')) return '__proto__';
    if (hasOwn(obj, 'constructor')) return 'constructor';
    if (hasOwn(obj, 'prototype')) return 'prototype';
    return null;
  }

  function getUtf8ByteLength(str) {
    var s = String(str == null ? '' : str);
    if (typeof TextEncoder === 'function') {
      try {
        return new TextEncoder().encode(s).length;
      } catch (err) {
        console.warn('[AiWorkspaceRegexTransfer] TextEncoder fallback triggered:', err && err.message);
      }
    }
    var bytes = 0;
    for (var i = 0; i < s.length; i++) {
      var code = s.charCodeAt(i);
      if (code < 0x80) bytes += 1;
      else if (code < 0x800) bytes += 2;
      else if (code >= 0xD800 && code <= 0xDBFF) {
        bytes += 4;
        i++;
      } else bytes += 3;
    }
    return bytes;
  }

  function clonePlainJsonValue(val, depth, seen) {
    if (depth > 16) {
      throw createTransferError('CORRUPT_RULE_RECORD', '规则配置嵌套层级过深，无法安全序列化');
    }
    if (val === null) return null;
    var t = typeof val;
    if (t === 'string' || t === 'boolean') return val;
    if (t === 'number') {
      if (!Number.isFinite(val)) {
        throw createTransferError('CORRUPT_RULE_RECORD', '规则配置包含非法数值 (NaN/Infinity)，无法安全序列化');
      }
      return val;
    }
    if (t !== 'object') {
      throw createTransferError('CORRUPT_RULE_RECORD', '规则配置包含不支持的数据类型: ' + t);
    }

    if (seen.indexOf(val) !== -1) {
      throw createTransferError('CORRUPT_RULE_RECORD', '规则配置存在循环引用，无法序列化');
    }

    var nextSeen = seen.concat([val]);
    if (Array.isArray(val)) {
      var arr = [];
      for (var i = 0; i < val.length; i++) {
        var item = val[i];
        if (item === undefined) {
          throw createTransferError('CORRUPT_RULE_RECORD', '规则数组配置包含 undefined 损坏元素');
        }
        arr.push(clonePlainJsonValue(item, depth + 1, nextSeen));
      }
      return arr;
    }

    var proto = Object.getPrototypeOf(val);
    var isPlainObj = (
      proto === null ||
      proto === Object.prototype ||
      proto === Object.getPrototypeOf({}) ||
      (Object.getPrototypeOf(proto) === null && hasOwn(proto, 'hasOwnProperty'))
    ) && Object.prototype.toString.call(val) === '[object Object]';
    if (!isPlainObj) {
      throw createTransferError('CORRUPT_RULE_RECORD', '规则配置包含非普通对象，无法安全序列化');
    }

    var out = {};
    var keys = Object.keys(val);
    for (var k = 0; k < keys.length; k++) {
      var key = keys[k];
      if (DANGEROUS_KEYS[key]) continue;
      var propVal = val[key];
      if (propVal === undefined) continue;
      out[key] = clonePlainJsonValue(propVal, depth + 1, nextSeen);
    }
    return out;
  }

  function sanitizeCapturesMetadata(captures) {
    if (captures == null) return [];
    if (!Array.isArray(captures)) {
      throw createTransferError('CORRUPT_RULE_RECORD', '规则 captures 字段数据结构损坏');
    }
    var out = [];
    for (var i = 0; i < captures.length; i++) {
      var c = captures[i];
      if (!c || typeof c !== 'object' || Array.isArray(c)) {
        throw createTransferError('CORRUPT_RULE_RECORD', '规则 captures 条目数据结构损坏');
      }
      var badKey = hasForbiddenProtoKeyOnSelf(c);
      if (badKey) {
        throw createTransferError('UNSAFE_OBJECT_STRUCTURE', '规则 captures 包含禁止的原型属性: ' + badKey);
      }
      var idxNum = Number(c.index);
      if (!Number.isFinite(idxNum)) {
        throw createTransferError('CORRUPT_RULE_RECORD', '规则 captures 索引非法');
      }
      out.push({
        index: idxNum,
        fieldName: c.fieldName != null ? String(c.fieldName) : null,
        label: c.label != null ? String(c.label) : '',
        name: c.name != null ? String(c.name) : null
      });
    }
    return out;
  }

  // ===== Phase 9.1 导出纯函数与下载逻辑 =====

  function sanitizeExportRuleRecord(rawRule, expectedScope) {
    if (!rawRule || typeof rawRule !== 'object' || Array.isArray(rawRule)) {
      throw createTransferError('CORRUPT_RULE_RECORD', '存在损坏的正则规则记录（非有效对象）');
    }
    if (expectedScope) {
      var cleanExpected = validateScopeStrict(expectedScope);
      if (rawRule.scope != null && String(rawRule.scope).trim() !== '' && String(rawRule.scope).trim() !== cleanExpected) {
        throw createTransferError('SCOPE_MISMATCH', '规则作用域与当前导出业务不匹配');
      }
    }

    if (typeof rawRule.name !== 'string' || rawRule.name.trim() === '') {
      throw createTransferError('CORRUPT_RULE_RECORD', '存在缺少有效名称的损坏规则记录');
    }
    if (typeof rawRule.pattern !== 'string') {
      throw createTransferError('CORRUPT_RULE_RECORD', '规则「' + rawRule.name.slice(0, 32) + '」的 pattern 字段损坏');
    }
    if (rawRule.replacement != null && typeof rawRule.replacement !== 'string') {
      throw createTransferError('CORRUPT_RULE_RECORD', '规则「' + rawRule.name.slice(0, 32) + '」的 replacement 字段损坏');
    }
    if (rawRule.flags != null && typeof rawRule.flags !== 'string') {
      throw createTransferError('CORRUPT_RULE_RECORD', '规则「' + rawRule.name.slice(0, 32) + '」的 flags 字段损坏');
    }

    var modeVal = rawRule.mode === 'tool' ? 'tool' : (rawRule.mode === 'general' || rawRule.mode == null ? 'general' : null);
    if (!modeVal) {
      throw createTransferError('CORRUPT_RULE_RECORD', '规则「' + rawRule.name.slice(0, 32) + '」的 mode 字段非法');
    }

    var catVal = null;
    if (modeVal === 'tool') {
      if (rawRule.category != null) {
        var catStr = String(rawRule.category);
        if (!VALID_CATEGORIES[catStr]) {
          throw createTransferError('CORRUPT_RULE_RECORD', '工具规则「' + rawRule.name.slice(0, 32) + '」包含未知分类');
        }
        catVal = catStr;
      }
    }

    var toolOptionsVal = null;
    if (modeVal === 'tool' && rawRule.toolOptions != null) {
      if (typeof rawRule.toolOptions !== 'object' || Array.isArray(rawRule.toolOptions)) {
        throw createTransferError('CORRUPT_RULE_RECORD', '规则「' + rawRule.name.slice(0, 32) + '」的 toolOptions 字段损坏');
      }
      toolOptionsVal = clonePlainJsonValue(rawRule.toolOptions, 0, []);
    }

    var orderNum = Number(rawRule.order);
    var orderVal = Number.isFinite(orderNum) ? orderNum : 0;

    var exportObj = {
      name: rawRule.name,
      description: rawRule.description != null ? String(rawRule.description) : '',
      mode: modeVal,
      category: catVal,
      target: rawRule.target != null ? String(rawRule.target) : '',
      pattern: rawRule.pattern,
      flags: rawRule.flags != null ? rawRule.flags : 'g',
      replacement: rawRule.replacement != null ? rawRule.replacement : '',
      enabled: typeof rawRule.enabled === 'boolean' ? rawRule.enabled : (rawRule.enabled !== false),
      userVisible: typeof rawRule.userVisible === 'boolean' ? rawRule.userVisible : (rawRule.userVisible === true),
      order: orderVal,
      toolOptions: toolOptionsVal,
      captures: sanitizeCapturesMetadata(rawRule.captures),
      localCss: typeof rawRule.localCss === 'string' ? rawRule.localCss : '',
      localCssEnabled: rawRule.localCssEnabled === true,
      useGlobalCss: rawRule.useGlobalCss !== false
    };
    if (rawRule.binding && typeof rawRule.binding === 'object') {
      var bt = rawRule.binding.messageTargets && typeof rawRule.binding.messageTargets === 'object' ? rawRule.binding.messageTargets : {};
      // 不导出具体角色/会话/剧情 ID，防止跨业务或隐私 ID 泄漏
      exportObj.binding = {
        usageScope: String(rawRule.binding.usageScope || 'global').trim(),
        boundIds: [],
        messageTargets: {
          aiReply: bt.aiReply !== false,
          userMessage: bt.userMessage === true,
          greeting: bt.greeting === true
        }
      };
    }
    if (rawRule.aiOutput && typeof rawRule.aiOutput === 'object') {
      exportObj.aiOutput = {
        enabled: rawRule.aiOutput.enabled === true,
        template: rawRule.aiOutput.template != null ? String(rawRule.aiOutput.template) : '',
        timing: String(rawRule.aiOutput.timing || 'replyEnd').trim(),
        timingCondition: rawRule.aiOutput.timingCondition != null ? String(rawRule.aiOutput.timingCondition) : '',
        requirements: rawRule.aiOutput.requirements != null ? String(rawRule.aiOutput.requirements) : '',
        constraints: rawRule.aiOutput.constraints != null ? String(rawRule.aiOutput.constraints) : '',
        customInstruction: rawRule.aiOutput.customInstruction != null ? String(rawRule.aiOutput.customInstruction) : '',
        instructionMode: rawRule.aiOutput.instructionMode === 'custom' ? 'custom' : 'structured',
        outputGroup: rawRule.aiOutput.outputGroup != null ? String(rawRule.aiOutput.outputGroup).trim() : '',
        initialStateExample: rawRule.aiOutput.initialStateExample != null ? String(rawRule.aiOutput.initialStateExample) : '',
        schemaVersion: 1
      };
    }
    return exportObj;
  }

  function serializeRegexRules(scope, rules) {
    var cleanScope = validateScopeStrict(scope);
    if (!Array.isArray(rules)) {
      throw createTransferError('INVALID_RULES_ARRAY', '待导出的规则列表格式无效');
    }
    if (rules.length > LIMITS.MAX_EXPORT_RULES) {
      throw createTransferError(
        'EXPORT_LIMIT_EXCEEDED',
        '单次导出规则数量 (' + rules.length + ') 超出上限 (' + LIMITS.MAX_EXPORT_RULES + ' 条)，可先点击「选择」进入批量选择模式后分批选择导出'
      );
    }

    var serializedList = [];
    for (var i = 0; i < rules.length; i++) {
      var cleanRule = sanitizeExportRuleRecord(rules[i], cleanScope);
      var singleJson;
      try {
        singleJson = JSON.stringify(cleanRule);
      } catch (err) {
        throw createTransferError('JSON_SERIALIZE_FAILED', '规则「' + cleanRule.name.slice(0, 32) + '」JSON 序列化失败');
      }
      var singleBytes = getUtf8ByteLength(singleJson);
      if (singleBytes > LIMITS.MAX_SINGLE_RULE_BYTES) {
        throw createTransferError(
          'EXPORT_LIMIT_EXCEEDED',
          '单条规则「' + cleanRule.name.slice(0, 24) + '」体积超出上限 (512 KB)'
        );
      }
      serializedList.push(cleanRule);
    }

    return serializedList;
  }

  function buildRegexExportPayload(scope, rules, options) {
    var cleanScope = validateScopeStrict(scope);
    var opts = options && typeof options === 'object' ? options : {};
    var cleanRules = serializeRegexRules(cleanScope, rules);
    var exportedAt = (typeof opts.exportedAt === 'string' && opts.exportedAt)
      ? opts.exportedAt
      : new Date().toISOString();

    var payload = {
      format: EXPORT_FORMAT,
      schemaVersion: EXPORT_SCHEMA_VERSION,
      exportedAt: exportedAt,
      sourceScope: cleanScope,
      rules: cleanRules
    };

    var jsonText;
    try {
      jsonText = JSON.stringify(payload, null, 2);
    } catch (err) {
      throw createTransferError('JSON_SERIALIZE_FAILED', '导出文件 JSON 序列化失败');
    }
    if (typeof jsonText !== 'string' || !jsonText) {
      throw createTransferError('JSON_SERIALIZE_FAILED', '导出文件内容生成异常');
    }

    var totalBytes = getUtf8ByteLength(jsonText);
    if (totalBytes > LIMITS.MAX_EXPORT_FILE_BYTES) {
      throw createTransferError(
        'EXPORT_LIMIT_EXCEEDED',
        '导出文件总大小 (' + Math.ceil(totalBytes / 1024) + ' KB) 超出上限 (5120 KB)，可先点击「选择」进入批量选择模式后分批选择导出'
      );
    }

    return {
      payload: payload,
      jsonText: jsonText,
      byteLength: totalBytes,
      ruleCount: cleanRules.length
    };
  }

  function sanitizeFilenameSegment(rawName, fallbackName, maxChars) {
    var maxLen = Number(maxChars) > 0 ? Number(maxChars) : 64;
    var s = String(rawName == null ? '' : rawName);
    s = s.replace(/[\u0000-\u001F\u007F]/g, '');
    s = s.replace(/[\\/:*?"<>|]/g, '_');
    s = s.replace(/\s+/g, ' ').replace(/_+/g, '_').replace(/^[.\s_]+|[.\s_]+$/g, '');

    if (!s) {
      s = fallbackName || '未命名规则';
    }
    if (/^(CON|PRN|AUX|NUL|COM[1-9]|LPT[1-9])$/i.test(s)) {
      s = 'rule_' + s;
    }

    var chars = Array.from(s);
    if (chars.length > maxLen) {
      s = chars.slice(0, maxLen).join('').replace(/[.\s_]+$/g, '') || (fallbackName || '未命名规则');
    }
    return s;
  }

  function formatLocalDateStamp(dateObj) {
    var d = dateObj instanceof Date && !isNaN(dateObj.getTime()) ? dateObj : new Date();
    var yyyy = String(d.getFullYear());
    var mm = String(d.getMonth() + 1).padStart(2, '0');
    var dd = String(d.getDate()).padStart(2, '0');
    return yyyy + mm + dd;
  }

  function buildSingleRuleFilename(ruleName) {
    var safeName = sanitizeFilenameSegment(ruleName, '未命名规则', 60);
    return '正则-' + safeName + '.json';
  }

  function buildAllRulesFilename(scope, dateObj) {
    var label = getScopeLabel(scope);
    var stamp = formatLocalDateStamp(dateObj);
    return label + '-正则规则-' + stamp + '.json';
  }

  function buildSelectedRulesFilename(scope, count, dateObj) {
    var label = getScopeLabel(scope);
    var n = Math.max(0, Math.floor(Number(count) || 0));
    var stamp = formatLocalDateStamp(dateObj);
    return label + '-正则选集-' + n + '条-' + stamp + '.json';
  }

  function inspectSyntaxWarnings(cleanRules) {
    var validator = global.validateRegexPattern;
    if (typeof validator !== 'function') return [];
    var badNames = [];
    for (var i = 0; i < cleanRules.length; i++) {
      var r = cleanRules[i];
      var res = validator(r.pattern, r.flags);
      if (!res || !res.valid) {
        badNames.push(r.name);
      }
    }
    return badNames;
  }

  // 检查导出规则是否超出 9.2 导入或 Worker 测试模块安全上限（只做提示，绝不静默截断或丢弃）
  function inspectExportCompatibilityWarnings(cleanRules) {
    var warnings = [];
    for (var i = 0; i < cleanRules.length; i++) {
      var r = cleanRules[i];
      var reasons = [];
      if (String(r.name || '').length > LIMITS.MAX_RULE_NAME_LEN) {
        reasons.push('名称超过 ' + LIMITS.MAX_RULE_NAME_LEN + ' 字符');
      }
      if (String(r.description || '').length > LIMITS.MAX_DESCRIPTION_LEN) {
        reasons.push('备注超过 ' + LIMITS.MAX_DESCRIPTION_LEN + ' 字符');
      }
      if (String(r.target || '').length > LIMITS.MAX_TARGET_LEN) {
        reasons.push('目标结构超过 ' + LIMITS.MAX_TARGET_LEN + ' 字符');
      }
      if (String(r.pattern || '').length > LIMITS.MAX_PATTERN_LEN) {
        reasons.push('表达式超过测试与导入上限 ' + LIMITS.MAX_PATTERN_LEN + ' 字符');
      }
      if (String(r.flags || '').length > LIMITS.MAX_FLAGS_LEN) {
        reasons.push('flags 超过 ' + LIMITS.MAX_FLAGS_LEN + ' 字符');
      }
      if (String(r.replacement || '').length > LIMITS.MAX_REPLACEMENT_LEN) {
        reasons.push('替换模板超过导入安全上限 ' + LIMITS.MAX_REPLACEMENT_LEN + ' 字符');
      } else if (String(r.replacement || '').length > 65536) {
        reasons.push('替换模板超过正式执行引擎上限 65536 字符（已保留原文，执行前需精简）');
      }
      if (Array.isArray(r.captures) && r.captures.length > LIMITS.MAX_CAPTURES_COUNT) {
        reasons.push('captures 数量超过 ' + LIMITS.MAX_CAPTURES_COUNT + ' 项');
      }
      if (typeof r.localCss === 'string' && r.localCss.length > LIMITS.MAX_LOCAL_CSS_LEN) {
        reasons.push('专属 CSS 超过导入安全上限 ' + LIMITS.MAX_LOCAL_CSS_LEN + ' 字符（已保留原文，未截断）');
      }
      if (r.aiOutput && typeof r.aiOutput === 'object') {
        if (typeof r.aiOutput.template === 'string' && r.aiOutput.template.length > LIMITS.MAX_AI_TEMPLATE_LEN) {
          reasons.push('AI 输出模板超过上限 ' + LIMITS.MAX_AI_TEMPLATE_LEN + ' 字符');
        }
        if (typeof r.aiOutput.timingCondition === 'string' && r.aiOutput.timingCondition.length > LIMITS.MAX_AI_TIMING_CONDITION_LEN) {
          reasons.push('AI 输出时机条件超过上限 ' + LIMITS.MAX_AI_TIMING_CONDITION_LEN + ' 字符');
        }
        if (typeof r.aiOutput.requirements === 'string' && r.aiOutput.requirements.length > LIMITS.MAX_AI_REQUIREMENTS_LEN) {
          reasons.push('AI 输出要求超过上限 ' + LIMITS.MAX_AI_REQUIREMENTS_LEN + ' 字符');
        }
        if (typeof r.aiOutput.constraints === 'string' && r.aiOutput.constraints.length > LIMITS.MAX_AI_CONSTRAINTS_LEN) {
          reasons.push('AI 输出约束超过上限 ' + LIMITS.MAX_AI_CONSTRAINTS_LEN + ' 字符');
        }
        if (typeof r.aiOutput.customInstruction === 'string' && r.aiOutput.customInstruction.length > LIMITS.MAX_AI_CUSTOM_INSTRUCTION_LEN) {
          reasons.push('AI 输出自定义指令超过上限 ' + LIMITS.MAX_AI_CUSTOM_INSTRUCTION_LEN + ' 字符');
        }
        if (typeof r.aiOutput.initialStateExample === 'string' && r.aiOutput.initialStateExample.length > LIMITS.MAX_AI_INITIAL_STATE_LEN) {
          reasons.push('AI 输出初始示例超过上限 ' + LIMITS.MAX_AI_INITIAL_STATE_LEN + ' 字符');
        }
      }
      if (reasons.length > 0) {
        warnings.push({
          name: r.name,
          reasons: reasons
        });
      }
    }
    return warnings;
  }

  function looksLikeHtmlComponentReplacement(replacement) {
    var text = String(replacement || '');
    if (!text) return false;
    return /<[a-zA-Z][\w:-]*(\s|>|\/)/.test(text) || /class\s*=|style\s*=|data-aiw-/i.test(text);
  }

  function inspectGlobalCssDependencyWarnings(cleanRules) {
    var list = Array.isArray(cleanRules) ? cleanRules : [];
    var names = [];
    for (var i = 0; i < list.length; i++) {
      var r = list[i];
      if (!r || typeof r !== 'object') continue;
      if (r.useGlobalCss !== false && looksLikeHtmlComponentReplacement(r.replacement)) {
        names.push(r.name || ('规则 #' + (i + 1)));
      }
    }
    return {
      usesGlobalCssCount: names.length,
      usesGlobalCssNames: names,
      globalCssNotice: names.length > 0 ? GLOBAL_CSS_DEPENDENCY_NOTICE : ''
    };
  }

  function downloadTextExport(rawText, filename, mimeType, defaultExt) {
    var ext = defaultExt ? (defaultExt.charAt(0) === '.' ? defaultExt : '.' + defaultExt) : '.txt';
    var stripExtRe = new RegExp(ext.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '$', 'i');
    var cleanFilename = sanitizeFilenameSegment(String(filename || '').replace(stripExtRe, ''), '导出文件', 80) + ext;

    if (typeof rawText !== 'string') {
      throw createTransferError('INVALID_PAYLOAD', '导出数据为空或格式无效');
    }

    if (
      typeof document === 'undefined' ||
      typeof document.createElement !== 'function' ||
      !document.body ||
      typeof Blob !== 'function' ||
      typeof URL === 'undefined' ||
      typeof URL.createObjectURL !== 'function'
    ) {
      throw createTransferError('DOWNLOAD_UNAVAILABLE', '当前浏览器或运行环境不支持文件下载');
    }

    var blob = new Blob([rawText], { type: mimeType || 'text/plain;charset=utf-8' });
    var objectUrl = '';
    var link = null;

    try {
      objectUrl = URL.createObjectURL(blob);
      if (!objectUrl) {
        throw createTransferError('DOWNLOAD_UNAVAILABLE', '无法创建下载文件链接');
      }
      link = document.createElement('a');
      link.href = objectUrl;
      link.download = cleanFilename;
      link.rel = 'noopener';
      link.style.display = 'none';
      document.body.appendChild(link);
      link.click();
    } catch (err) {
      if (link && link.parentNode) {
        link.parentNode.removeChild(link);
      }
      if (objectUrl && typeof URL.revokeObjectURL === 'function') {
        URL.revokeObjectURL(objectUrl);
      }
      if (err && err.code) throw err;
      throw createTransferError('DOWNLOAD_FAILED', '触发文件下载失败：' + ((err && err.message) || '未知错误'));
    }

    setTimeout(function() {
      try {
        if (link && link.parentNode) {
          link.parentNode.removeChild(link);
        }
      } catch (domErr) {
        console.warn('[AiWorkspaceRegexTransfer] cleanup download anchor warning:', domErr && domErr.message);
      }
      try {
        if (objectUrl && typeof URL.revokeObjectURL === 'function') {
          URL.revokeObjectURL(objectUrl);
        }
      } catch (urlErr) {
        console.warn('[AiWorkspaceRegexTransfer] revokeObjectURL warning:', urlErr && urlErr.message);
      }
    }, 1500);

    return {
      ok: true,
      filename: cleanFilename,
      byteLength: getUtf8ByteLength(rawText)
    };
  }

  function downloadRegexExport(payloadOrText, filename) {
    var jsonText;
    if (typeof payloadOrText === 'string') {
      jsonText = payloadOrText;
    } else if (payloadOrText && typeof payloadOrText === 'object') {
      if (typeof payloadOrText.jsonText === 'string') {
        jsonText = payloadOrText.jsonText;
      } else {
        try {
          jsonText = JSON.stringify(payloadOrText, null, 2);
        } catch (err) {
          throw createTransferError('JSON_SERIALIZE_FAILED', '导出文件 JSON 序列化失败');
        }
      }
    } else {
      throw createTransferError('INVALID_PAYLOAD', '导出数据为空或格式无效');
    }
    return downloadTextExport(
      jsonText,
      String(filename || '正则导出').replace(/\.json$/i, ''),
      'application/json;charset=utf-8',
      '.json'
    );
  }

  function getRegexDataService() {
    if (global.AiWorkspaceRegex && typeof global.AiWorkspaceRegex.listRegexRules === 'function' && typeof global.AiWorkspaceRegex.getRegexRule === 'function') {
      return global.AiWorkspaceRegex;
    }
    if (global.AiWorkspaceStorage && typeof global.AiWorkspaceStorage.listRegexRules === 'function' && typeof global.AiWorkspaceStorage.getRegexRule === 'function') {
      return global.AiWorkspaceStorage;
    }
    throw createTransferError('STORAGE_UNAVAILABLE', '正则公共数据服务尚未就绪');
  }

  function acquireExportGuard(lockKey) {
    var now = Date.now();
    if (_activeExportLocks[lockKey]) {
      throw createTransferError('EXPORT_IN_PROGRESS', '正在导出中，请勿重复点击');
    }
    var lastTs = _lastExportTimestamps[lockKey] || 0;
    if (now - lastTs < LIMITS.MIN_EXPORT_COOLDOWN_MS) {
      throw createTransferError('EXPORT_COOLDOWN', '操作过于频繁，请稍后再试');
    }
    _activeExportLocks[lockKey] = true;
    _lastExportTimestamps[lockKey] = now;
  }

  function releaseExportGuard(lockKey) {
    delete _activeExportLocks[lockKey];
  }

  async function exportRegexRule(scope, ruleId, options) {
    var cleanScope = validateScopeStrict(scope);
    var rid = String(ruleId == null ? '' : ruleId).trim();
    if (!rid) {
      throw createTransferError('INVALID_RULE_ID', '未指定要导出的正则规则 ID');
    }

    var lockKey = cleanScope + ':single:' + rid;
    acquireExportGuard(lockKey);
    try {
      var service = getRegexDataService();
      var rule;
      try {
        rule = await service.getRegexRule(cleanScope, rid);
      } catch (readErr) {
        throw createTransferError('STORAGE_READ_FAILED', '读取正则规则失败：' + ((readErr && readErr.message) || '存储异常'));
      }

      if (!rule) {
        throw createTransferError('RULE_NOT_FOUND', '正则规则不存在、已被删除或不属于当前业务');
      }
      if (rule.scope && rule.scope !== cleanScope) {
        throw createTransferError('SCOPE_MISMATCH', '正则规则所属业务与当前页面不匹配');
      }

      var built = buildRegexExportPayload(cleanScope, [rule], options);
      var syntaxWarnings = inspectSyntaxWarnings(built.payload.rules);
      var compatWarnings = inspectExportCompatibilityWarnings(built.payload.rules);
      var globalCssDep = inspectGlobalCssDependencyWarnings(built.payload.rules);
      var filename = buildSingleRuleFilename(rule.name);
      var dlRes = downloadRegexExport(built, filename);

      return {
        ok: true,
        scope: cleanScope,
        schemaVersion: EXPORT_SCHEMA_VERSION,
        filename: dlRes.filename,
        ruleCount: 1,
        byteLength: built.byteLength,
        syntaxWarningCount: syntaxWarnings.length,
        syntaxWarningNames: syntaxWarnings,
        compatWarningCount: compatWarnings.length,
        compatWarnings: compatWarnings,
        usesGlobalCssCount: globalCssDep.usesGlobalCssCount,
        usesGlobalCssNames: globalCssDep.usesGlobalCssNames,
        globalCssNotice: globalCssDep.globalCssNotice
      };
    } finally {
      releaseExportGuard(lockKey);
    }
  }

  async function exportAllRegexRules(scope, options) {
    var cleanScope = validateScopeStrict(scope);
    var lockKey = cleanScope + ':all';
    acquireExportGuard(lockKey);

    try {
      var service = getRegexDataService();
      var rules;
      try {
        rules = await service.listRegexRules(cleanScope);
      } catch (readErr) {
        throw createTransferError('STORAGE_READ_FAILED', '读取业务正则列表失败：' + ((readErr && readErr.message) || '存储异常'));
      }

      if (!Array.isArray(rules)) {
        throw createTransferError('CORRUPT_RULE_RECORD', '读取到的正则规则列表数据结构异常');
      }
      if (rules.length === 0) {
        throw createTransferError('EMPTY_RULES', '当前暂无可导出的正则规则');
      }

      for (var i = 0; i < rules.length; i++) {
        if (!rules[i] || (rules[i].scope && rules[i].scope !== cleanScope)) {
          throw createTransferError('SCOPE_MISMATCH', '检测到规则作用域归属异常，已中止导出');
        }
      }

      var built = buildRegexExportPayload(cleanScope, rules, options);
      var syntaxWarnings = inspectSyntaxWarnings(built.payload.rules);
      var compatWarnings = inspectExportCompatibilityWarnings(built.payload.rules);
      var globalCssDep = inspectGlobalCssDependencyWarnings(built.payload.rules);
      var filename = buildAllRulesFilename(cleanScope, new Date());
      var dlRes = downloadRegexExport(built, filename);

      return {
        ok: true,
        scope: cleanScope,
        schemaVersion: EXPORT_SCHEMA_VERSION,
        filename: dlRes.filename,
        ruleCount: built.ruleCount,
        byteLength: built.byteLength,
        syntaxWarningCount: syntaxWarnings.length,
        syntaxWarningNames: syntaxWarnings,
        compatWarningCount: compatWarnings.length,
        compatWarnings: compatWarnings,
        usesGlobalCssCount: globalCssDep.usesGlobalCssCount,
        usesGlobalCssNames: globalCssDep.usesGlobalCssNames,
        globalCssNotice: globalCssDep.globalCssNotice
      };
    } finally {
      releaseExportGuard(lockKey);
    }
  }

  // Phase 9.3 批量导出选中规则（严格校验作用域、按正式列表顺序输出、使用统一 9.1 协议）
  async function exportSelectedRegexRules(scope, selectedIds, options) {
    var cleanScope = validateScopeStrict(scope);
    if (!Array.isArray(selectedIds) || selectedIds.length === 0) {
      throw createTransferError('NO_RULES_SELECTED', '请先选择要导出的正则规则');
    }

    var uniqueIdMap = {};
    var uniqueIds = [];
    for (var ui = 0; ui < selectedIds.length; ui++) {
      var sid = String(selectedIds[ui] == null ? '' : selectedIds[ui]).trim();
      if (!sid || uniqueIdMap[sid]) continue;
      uniqueIdMap[sid] = true;
      uniqueIds.push(sid);
    }
    if (uniqueIds.length === 0) {
      throw createTransferError('NO_RULES_SELECTED', '请先选择要导出的正则规则');
    }

    var lockKey = cleanScope + ':selected';
    acquireExportGuard(lockKey);
    try {
      var service = getRegexDataService();
      var orderedRules;
      try {
        orderedRules = await service.listRegexRules(cleanScope);
      } catch (readErr) {
        throw createTransferError('STORAGE_READ_FAILED', '读取业务正则列表失败：' + ((readErr && readErr.message) || '存储异常'));
      }
      if (!Array.isArray(orderedRules)) {
        throw createTransferError('CORRUPT_RULE_RECORD', '读取到的正则规则列表数据结构异常');
      }

      // 按正式列表顺序筛选，并校验选中规则存在性及明确 scope 归属
      var matchedRules = [];
      var foundIds = {};
      for (var i = 0; i < orderedRules.length; i++) {
        var r = orderedRules[i];
        if (!r || !r.id) continue;
        if (!uniqueIdMap[r.id]) continue;
        if (r.scope && r.scope !== cleanScope) {
          throw createTransferError('SCOPE_MISMATCH', '检测到规则作用域归属异常，已中止导出');
        }
        var verifiedRule = await service.getRegexRule(cleanScope, r.id);
        if (!verifiedRule || verifiedRule.scope !== cleanScope) {
          throw createTransferError('RULE_NOT_FOUND', '部分选中规则已不存在或无权在当前业务导出');
        }
        matchedRules.push(verifiedRule);
        foundIds[r.id] = true;
      }

      if (matchedRules.length !== uniqueIds.length) {
        throw createTransferError('SELECTION_OUTDATED', '部分选中规则已被删除或不属于当前业务，请刷新列表后重新选择');
      }

      var built = buildRegexExportPayload(cleanScope, matchedRules, options);
      var syntaxWarnings = inspectSyntaxWarnings(built.payload.rules);
      var compatWarnings = inspectExportCompatibilityWarnings(built.payload.rules);
      var globalCssDep = inspectGlobalCssDependencyWarnings(built.payload.rules);
      var filename = buildSelectedRulesFilename(cleanScope, built.ruleCount, new Date());
      var dlRes = downloadRegexExport(built, filename);

      return {
        ok: true,
        scope: cleanScope,
        schemaVersion: EXPORT_SCHEMA_VERSION,
        filename: dlRes.filename,
        ruleCount: built.ruleCount,
        byteLength: built.byteLength,
        syntaxWarningCount: syntaxWarnings.length,
        syntaxWarningNames: syntaxWarnings,
        compatWarningCount: compatWarnings.length,
        compatWarnings: compatWarnings,
        usesGlobalCssCount: globalCssDep.usesGlobalCssCount,
        usesGlobalCssNames: globalCssDep.usesGlobalCssNames,
        globalCssNotice: globalCssDep.globalCssNotice
      };
    } finally {
      releaseExportGuard(lockKey);
    }
  }

  // ===== Phase 9.2 正则导入、校验、冲突检测、计划生成与提交 =====

  // 防御原型污染与超深/超大恶意对象结构
  function assertSafeUntrustedTree(val, maxDepth, depth, seen) {
    if (depth > maxDepth) {
      throw createTransferError('UNSAFE_OBJECT_STRUCTURE', '配置对象嵌套层级超过安全限制 (' + maxDepth + ')');
    }
    if (val === null) return;
    var t = typeof val;
    if (t === 'string') {
      if (val.length > LIMITS.MAX_TOOL_OPTION_STRING_LEN) {
        throw createTransferError('IMPORT_FIELD_TOO_LONG', '配置字段文本长度超出限制 (' + LIMITS.MAX_TOOL_OPTION_STRING_LEN + ')');
      }
      return;
    }
    if (t === 'boolean') return;
    if (t === 'number') {
      if (!Number.isFinite(val)) {
        throw createTransferError('INVALID_FIELD_TYPE', '配置中包含非有限数字');
      }
      return;
    }
    if (t !== 'object') {
      throw createTransferError('INVALID_FIELD_TYPE', '配置包含非法值类型: ' + t);
    }
    if (seen.indexOf(val) !== -1) {
      throw createTransferError('UNSAFE_OBJECT_STRUCTURE', '配置中存在循环引用');
    }
    var nextSeen = seen.concat([val]);
    if (Array.isArray(val)) {
      if (val.length > LIMITS.MAX_TOOL_OPTION_ARRAY_LEN) {
        throw createTransferError('IMPORT_LIMIT_EXCEEDED', '配置数组长度超过限制 (' + LIMITS.MAX_TOOL_OPTION_ARRAY_LEN + ')');
      }
      for (var i = 0; i < val.length; i++) {
        assertSafeUntrustedTree(val[i], maxDepth, depth + 1, nextSeen);
      }
      return;
    }
    var badKey = hasForbiddenProtoKeyOnSelf(val);
    if (badKey) {
      throw createTransferError('UNSAFE_OBJECT_STRUCTURE', '检测到禁止的原型或构造器属性: ' + badKey);
    }
    var keys = Object.keys(val);
    if (keys.length > 64) {
      throw createTransferError('IMPORT_LIMIT_EXCEEDED', '配置对象键数量超过限制');
    }
    for (var k = 0; k < keys.length; k++) {
      assertSafeUntrustedTree(val[keys[k]], maxDepth, depth + 1, nextSeen);
    }
  }

  function stripUtf8Bom(text) {
    var s = String(text == null ? '' : text);
    if (s.charCodeAt(0) === 0xFEFF) {
      return s.slice(1);
    }
    return s;
  }

  function parseRegexImportText(rawText, fileName) {
    if (typeof rawText !== 'string') {
      throw createTransferError('INVALID_FILE_CONTENT', '文件内容无效');
    }
    var totalBytes = getUtf8ByteLength(rawText);
    if (totalBytes > LIMITS.MAX_IMPORT_FILE_BYTES) {
      throw createTransferError(
        'IMPORT_FILE_TOO_LARGE',
        '文件大小 (' + (totalBytes / (1024 * 1024)).toFixed(2) + ' MiB) 超出上限 (10 MiB)'
      );
    }
    var cleanText = stripUtf8Bom(rawText).trim();
    if (!cleanText) {
      throw createTransferError('EMPTY_FILE', '导入文件为空');
    }
    var parsed;
    try {
      parsed = JSON.parse(cleanText);
    } catch (jsonErr) {
      throw createTransferError('INVALID_JSON', '文件不是合法的 JSON 格式，请检查文件内容是否损坏');
    }
    return {
      fileName: String(fileName || 'import.json'),
      byteLength: totalBytes,
      payload: parsed
    };
  }

  function readFileAsTextUtf8(file) {
    if (file && typeof file.text === 'function') {
      return file.text();
    }
    if (typeof FileReader === 'function') {
      return new Promise(function(resolve, reject) {
        var reader = new FileReader();
        reader.onload = function() { resolve(String(reader.result || '')); };
        reader.onerror = function() { reject(createTransferError('FILE_READ_FAILED', '读取本地文件失败')); };
        reader.readAsText(file, 'utf-8');
      });
    }
    return Promise.reject(createTransferError('FILE_READ_UNAVAILABLE', '当前运行环境不支持本地文件读取'));
  }

  async function parseRegexImportFile(file) {
    if (!file || typeof file !== 'object') {
      throw createTransferError('NO_FILE_SELECTED', '未选择导入文件');
    }
    var fileName = String(file.name || '').trim() || 'import.json';
    var lowerName = fileName.toLowerCase();
    var fileType = String(file.type || '').toLowerCase();
    var isJsonExt = lowerName.slice(-5) === '.json';
    var isJsonMime = fileType.indexOf('json') !== -1 || fileType === '';
    if (!isJsonExt && !isJsonMime) {
      throw createTransferError('INVALID_FILE_TYPE', '请选择 .json 格式的正则导出文件');
    }
    var fileSize = Number(file.size);
    if (Number.isFinite(fileSize) && fileSize > LIMITS.MAX_IMPORT_FILE_BYTES) {
      throw createTransferError(
        'IMPORT_FILE_TOO_LARGE',
        '文件大小 (' + (fileSize / (1024 * 1024)).toFixed(2) + ' MiB) 超出上限 (10 MiB)，已停止读取'
      );
    }
    var rawText;
    try {
      rawText = await readFileAsTextUtf8(file);
    } catch (readErr) {
      if (readErr && readErr.code) throw readErr;
      throw createTransferError('FILE_READ_FAILED', '读取文件失败：' + ((readErr && readErr.message) || 'IO 异常'));
    }
    return parseRegexImportText(rawText, fileName);
  }

  function validateRegexImportPayload(payload) {
    if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
      throw createTransferError('INVALID_FORMAT', '文件内容根节点必须为 JSON 对象');
    }
    var rootBadKey = hasForbiddenProtoKeyOnSelf(payload);
    if (rootBadKey) {
      throw createTransferError('UNSAFE_OBJECT_STRUCTURE', '文件根节点包含禁止的原型或构造器属性: ' + rootBadKey);
    }
    if (payload.format !== EXPORT_FORMAT) {
      throw createTransferError(
        'UNSUPPORTED_FORMAT',
        '不支持的文件格式（仅支持本系统规范导出的 ai-workspace-regex 格式，暂不支持第三方格式）'
      );
    }
    if (typeof payload.schemaVersion !== 'number' || SUPPORTED_IMPORT_SCHEMA_VERSIONS.indexOf(payload.schemaVersion) === -1) {
      throw createTransferError(
        'UNSUPPORTED_VERSION',
        '不支持的文件格式版本 (' + String(payload.schemaVersion) + ')，当前仅支持 schemaVersion: ' + SUPPORTED_IMPORT_SCHEMA_VERSIONS.join(', ')
      );
    }
    if (!Array.isArray(payload.rules)) {
      throw createTransferError('INVALID_FORMAT', '导出文件缺少合法的 rules 规则数组');
    }
    if (payload.rules.length === 0) {
      throw createTransferError('EMPTY_RULES', '导入文件中不包含任何正则规则（rules 数组为空）');
    }
    if (payload.rules.length > LIMITS.MAX_IMPORT_RULES) {
      throw createTransferError(
        'IMPORT_LIMIT_EXCEEDED',
        '导入文件规则数量 (' + payload.rules.length + ') 超出单次导入上限 (' + LIMITS.MAX_IMPORT_RULES + ' 条)'
      );
    }

    var sourceScopeRaw = payload.sourceScope != null ? String(payload.sourceScope).trim() : null;
    var sourceScopeInfo = (sourceScopeRaw === 'zhiyu' || sourceScopeRaw === 'dream') ? sourceScopeRaw : null;

    return {
      ok: true,
      format: EXPORT_FORMAT,
      schemaVersion: payload.schemaVersion,
      exportedAt: typeof payload.exportedAt === 'string' ? payload.exportedAt : null,
      sourceScope: sourceScopeInfo,
      sourceScopeRaw: sourceScopeRaw,
      rawRulesCount: payload.rules.length,
      rawRules: payload.rules
    };
  }

  function validateToolOptionsWhitelist(category, rawToolOptions, warnings) {
    if (rawToolOptions == null) {
      warnings.push('工具模式规则缺少 toolOptions，将保留已有表达式与模板原样导入');
      return null;
    }
    if (typeof rawToolOptions !== 'object' || Array.isArray(rawToolOptions)) {
      throw createTransferError('INVALID_TOOL_OPTIONS', 'toolOptions 必须为普通 JSON 对象');
    }
    assertSafeUntrustedTree(rawToolOptions, LIMITS.MAX_TOOL_OPTION_DEPTH, 0, []);

    var out = {};
    var keys = Object.keys(rawToolOptions);
    var unknownOptKeys = [];

    if (category === 'component') {
      var allowedComp = { componentType: true };
      for (var ci = 0; ci < keys.length; ci++) {
        if (!allowedComp[keys[ci]]) unknownOptKeys.push(keys[ci]);
      }
      var ct = rawToolOptions.componentType;
      if (ct != null && ct !== 'static' && ct !== 'dynamic') {
        throw createTransferError('INVALID_TOOL_OPTIONS', 'componentType 仅允许 static 或 dynamic');
      }
      out.componentType = ct === 'dynamic' ? 'dynamic' : 'static';
    } else if (category === 'symbol') {
      var allowedSym = { startSymbol: true, endSymbol: true, allowMultiline: true };
      for (var si = 0; si < keys.length; si++) {
        if (!allowedSym[keys[si]]) unknownOptKeys.push(keys[si]);
      }
      if (rawToolOptions.startSymbol != null && typeof rawToolOptions.startSymbol !== 'string') {
        throw createTransferError('INVALID_TOOL_OPTIONS', 'symbol.startSymbol 必须为字符串');
      }
      if (rawToolOptions.endSymbol != null && typeof rawToolOptions.endSymbol !== 'string') {
        throw createTransferError('INVALID_TOOL_OPTIONS', 'symbol.endSymbol 必须为字符串');
      }
      if (rawToolOptions.allowMultiline != null && typeof rawToolOptions.allowMultiline !== 'boolean') {
        throw createTransferError('INVALID_TOOL_OPTIONS', 'symbol.allowMultiline 必须为布尔值');
      }
      out.startSymbol = rawToolOptions.startSymbol != null ? rawToolOptions.startSymbol : '“';
      out.endSymbol = rawToolOptions.endSymbol != null ? rawToolOptions.endSymbol : '”';
      out.allowMultiline = rawToolOptions.allowMultiline === true;
    } else if (category === 'textStyle') {
      var allowedTs = { styleType: true, keywords: true, caseSensitive: true, textStyle: true, emojiContent: true, imageContent: true };
      for (var ti = 0; ti < keys.length; ti++) {
        if (!allowedTs[keys[ti]]) unknownOptKeys.push(keys[ti]);
      }
      var st = rawToolOptions.styleType != null ? rawToolOptions.styleType : 'text';
      if (st !== 'text' && st !== 'emoji' && st !== 'image') {
        throw createTransferError('INVALID_TOOL_OPTIONS', 'textStyle.styleType 非法');
      }
      var tsKeywords = [];
      if (rawToolOptions.keywords != null) {
        if (!Array.isArray(rawToolOptions.keywords)) {
          throw createTransferError('INVALID_TOOL_OPTIONS', 'textStyle.keywords 必须为字符串数组');
        }
        for (var tki = 0; tki < rawToolOptions.keywords.length; tki++) {
          if (typeof rawToolOptions.keywords[tki] !== 'string') {
            throw createTransferError('INVALID_TOOL_OPTIONS', 'textStyle.keywords 数组元素必须为字符串');
          }
          tsKeywords.push(rawToolOptions.keywords[tki]);
        }
      }
      if (rawToolOptions.caseSensitive != null && typeof rawToolOptions.caseSensitive !== 'boolean') {
        throw createTransferError('INVALID_TOOL_OPTIONS', 'textStyle.caseSensitive 必须为布尔值');
      }
      if (rawToolOptions.emojiContent != null && typeof rawToolOptions.emojiContent !== 'string') {
        throw createTransferError('INVALID_TOOL_OPTIONS', 'textStyle.emojiContent 必须为字符串');
      }
      var textStyleObj = {};
      if (rawToolOptions.textStyle != null) {
        if (typeof rawToolOptions.textStyle !== 'object' || Array.isArray(rawToolOptions.textStyle)) {
          throw createTransferError('INVALID_TOOL_OPTIONS', 'textStyle.textStyle 必须为对象');
        }
        var tsObjKeys = Object.keys(rawToolOptions.textStyle);
        for (var tsk = 0; tsk < tsObjKeys.length; tsk++) {
          var kName = tsObjKeys[tsk];
          var kVal = rawToolOptions.textStyle[kName];
          if (typeof kVal !== 'string' && typeof kVal !== 'boolean' && typeof kVal !== 'number') {
            throw createTransferError('INVALID_TOOL_OPTIONS', 'textStyle.textStyle 包含非法字段值');
          }
          textStyleObj[kName] = kVal;
        }
      }
      var imageContentObj = {};
      if (rawToolOptions.imageContent != null) {
        if (typeof rawToolOptions.imageContent !== 'object' || Array.isArray(rawToolOptions.imageContent)) {
          throw createTransferError('INVALID_TOOL_OPTIONS', 'textStyle.imageContent 必须为对象');
        }
        var icKeys = Object.keys(rawToolOptions.imageContent);
        for (var ick = 0; ick < icKeys.length; ick++) {
          var icName = icKeys[ick];
          var icVal = rawToolOptions.imageContent[icName];
          if (typeof icVal !== 'string' && typeof icVal !== 'boolean' && typeof icVal !== 'number') {
            throw createTransferError('INVALID_TOOL_OPTIONS', 'textStyle.imageContent 包含非法字段值');
          }
          imageContentObj[icName] = icVal;
        }
      }
      out.styleType = st;
      out.keywords = tsKeywords;
      out.caseSensitive = rawToolOptions.caseSensitive !== false;
      out.textStyle = textStyleObj;
      out.emojiContent = rawToolOptions.emojiContent != null ? rawToolOptions.emojiContent : '';
      out.imageContent = imageContentObj;
    } else if (category === 'filter') {
      var allowedFlt = { filterType: true, keywords: true, caseSensitive: true, startSymbol: true, endSymbol: true, allowMultiline: true, tagName: true };
      for (var fi = 0; fi < keys.length; fi++) {
        if (!allowedFlt[keys[fi]]) unknownOptKeys.push(keys[fi]);
      }
      var ft = rawToolOptions.filterType != null ? rawToolOptions.filterType : 'literal';
      if (ft !== 'literal' && ft !== 'symbol' && ft !== 'xml') {
        throw createTransferError('INVALID_TOOL_OPTIONS', 'filter.filterType 非法');
      }
      var fltKeywords = [];
      if (rawToolOptions.keywords != null) {
        if (!Array.isArray(rawToolOptions.keywords)) {
          throw createTransferError('INVALID_TOOL_OPTIONS', 'filter.keywords 必须为字符串数组');
        }
        for (var fki = 0; fki < rawToolOptions.keywords.length; fki++) {
          if (typeof rawToolOptions.keywords[fki] !== 'string') {
            throw createTransferError('INVALID_TOOL_OPTIONS', 'filter.keywords 数组元素必须为字符串');
          }
          fltKeywords.push(rawToolOptions.keywords[fki]);
        }
      }
      if (rawToolOptions.caseSensitive != null && typeof rawToolOptions.caseSensitive !== 'boolean') {
        throw createTransferError('INVALID_TOOL_OPTIONS', 'filter.caseSensitive 必须为布尔值');
      }
      if (rawToolOptions.startSymbol != null && typeof rawToolOptions.startSymbol !== 'string') {
        throw createTransferError('INVALID_TOOL_OPTIONS', 'filter.startSymbol 必须为字符串');
      }
      if (rawToolOptions.endSymbol != null && typeof rawToolOptions.endSymbol !== 'string') {
        throw createTransferError('INVALID_TOOL_OPTIONS', 'filter.endSymbol 必须为字符串');
      }
      if (rawToolOptions.allowMultiline != null && typeof rawToolOptions.allowMultiline !== 'boolean') {
        throw createTransferError('INVALID_TOOL_OPTIONS', 'filter.allowMultiline 必须为布尔值');
      }
      if (rawToolOptions.tagName != null && typeof rawToolOptions.tagName !== 'string') {
        throw createTransferError('INVALID_TOOL_OPTIONS', 'filter.tagName 必须为字符串');
      }
      out.filterType = ft;
      out.keywords = fltKeywords;
      out.caseSensitive = rawToolOptions.caseSensitive !== false;
      out.startSymbol = rawToolOptions.startSymbol != null ? rawToolOptions.startSymbol : '[隐藏]';
      out.endSymbol = rawToolOptions.endSymbol != null ? rawToolOptions.endSymbol : '[/隐藏]';
      out.allowMultiline = rawToolOptions.allowMultiline !== false;
      out.tagName = rawToolOptions.tagName != null ? rawToolOptions.tagName : 'thoughts';
    } else {
      throw createTransferError('INVALID_TOOL_OPTIONS', '存在 toolOptions 但缺少有效的工具分类');
    }

    if (unknownOptKeys.length > 0) {
      warnings.push('toolOptions 中存在未知字段 (' + unknownOptKeys.slice(0, 5).join(', ') + ')，已自动忽略');
    }
    return out;
  }

  function validateImportedCaptures(rawCaptures) {
    if (rawCaptures == null) return [];
    if (!Array.isArray(rawCaptures)) {
      throw createTransferError('INVALID_CAPTURES', 'captures 字段必须为数组');
    }
    if (rawCaptures.length > LIMITS.MAX_CAPTURES_COUNT) {
      throw createTransferError('IMPORT_LIMIT_EXCEEDED', 'captures 元数据数量超过上限 (' + LIMITS.MAX_CAPTURES_COUNT + ')');
    }
    var out = [];
    for (var i = 0; i < rawCaptures.length; i++) {
      var item = rawCaptures[i];
      if (!item || typeof item !== 'object' || Array.isArray(item)) {
        throw createTransferError('INVALID_CAPTURES', 'captures 条目必须为普通对象');
      }
      var badK = hasForbiddenProtoKeyOnSelf(item);
      if (badK) {
        throw createTransferError('UNSAFE_OBJECT_STRUCTURE', 'captures 条目包含禁止属性: ' + badK);
      }
      if (typeof item.index !== 'number' || !Number.isFinite(item.index) || item.index < 1 || Math.floor(item.index) !== item.index) {
        throw createTransferError('INVALID_CAPTURES', 'captures 索引必须为正整数');
      }
      if (item.fieldName != null && typeof item.fieldName !== 'string') {
        throw createTransferError('INVALID_CAPTURES', 'captures.fieldName 必须为字符串或 null');
      }
      if (item.label != null && typeof item.label !== 'string') {
        throw createTransferError('INVALID_CAPTURES', 'captures.label 必须为字符串');
      }
      if (item.name != null && typeof item.name !== 'string') {
        throw createTransferError('INVALID_CAPTURES', 'captures.name 必须为字符串或 null');
      }
      out.push({
        index: item.index,
        fieldName: item.fieldName != null ? item.fieldName : null,
        label: item.label != null ? item.label : '',
        name: item.name != null ? item.name : null
      });
    }
    return out;
  }

  // 纯函数：严格校验并规范化单条导入规则（不执行正则，不 trim 表达式/替换模板，不写数据库）
  function normalizeImportedRegexRule(rawRecord, index) {
    var idx = Number(index) || 0;
    var errors = [];
    var warnings = [];
    var ignoredKeys = [];

    if (!rawRecord || typeof rawRecord !== 'object' || Array.isArray(rawRecord)) {
      return {
        index: idx,
        valid: false,
        errors: ['规则记录必须为 JSON 对象'],
        warnings: [],
        ignoredKeys: [],
        rule: null,
        rawName: '未知规则 #' + (idx + 1)
      };
    }

    var rootBadKey = hasForbiddenProtoKeyOnSelf(rawRecord);
    if (rootBadKey) {
      return {
        index: idx,
        valid: false,
        errors: ['检测到恶意或禁止的原型属性 (' + rootBadKey + ')，已拒绝此规则'],
        warnings: [],
        ignoredKeys: [],
        rule: null,
        rawName: typeof rawRecord.name === 'string' ? rawRecord.name : ('规则 #' + (idx + 1))
      };
    }

    var allKeys = Object.keys(rawRecord);
    for (var ki = 0; ki < allKeys.length; ki++) {
      var k = allKeys[ki];
      if (!ALLOWED_IMPORT_KEYS_MAP[k]) {
        ignoredKeys.push(k);
      }
    }
    if (ignoredKeys.length > 0) {
      var hasUntrustedIdentity = ignoredKeys.some(function(ik) {
        return ik === 'id' || ik === 'scope' || ik === 'createdAt' || ik === 'updatedAt' || ik === 'schemaVersion' || ik === 'userId' || ik === 'accountId';
      });
      if (hasUntrustedIdentity) {
        warnings.push('已忽略非可信身份/内部时间字段 (' + ignoredKeys.slice(0, 6).join(', ') + ')，导入后将由系统重新分配');
      } else {
        warnings.push('已忽略未知字段 (' + ignoredKeys.slice(0, 6).join(', ') + ')');
      }
    }

    // 1. 名称校验
    var rawNameForDisplay = typeof rawRecord.name === 'string' && rawRecord.name.trim()
      ? rawRecord.name.trim()
      : ('规则 #' + (idx + 1));

    var nameClean = '';
    if (typeof rawRecord.name !== 'string') {
      errors.push('规则名称缺失或不是字符串');
    } else if (rawRecord.name.trim() === '') {
      errors.push('规则名称不能为空或纯空白');
    } else if (rawRecord.name.length > LIMITS.MAX_RULE_NAME_LEN) {
      errors.push('规则名称长度 (' + rawRecord.name.length + ') 超过上限 (' + LIMITS.MAX_RULE_NAME_LEN + ')');
    } else {
      nameClean = rawRecord.name.trim();
    }

    // 2. 备注与目标结构（允许为空，不自动 trim target 以外的内容；保留原文本）
    var descVal = '';
    if (rawRecord.description != null) {
      if (typeof rawRecord.description !== 'string') {
        errors.push('description 必须为字符串');
      } else if (rawRecord.description.length > LIMITS.MAX_DESCRIPTION_LEN) {
        errors.push('备注长度超过上限 (' + LIMITS.MAX_DESCRIPTION_LEN + ')');
      } else {
        descVal = rawRecord.description;
      }
    }

    var targetVal = '';
    if (rawRecord.target != null) {
      if (typeof rawRecord.target !== 'string') {
        errors.push('target 必须为字符串');
      } else if (rawRecord.target.length > LIMITS.MAX_TARGET_LEN) {
        errors.push('target 长度超过上限 (' + LIMITS.MAX_TARGET_LEN + ')');
      } else {
        targetVal = rawRecord.target;
      }
    }

    // 3. 模式与分类
    var modeVal = null;
    if (rawRecord.mode !== 'general' && rawRecord.mode !== 'tool') {
      errors.push('mode 必须为 general 或 tool');
    } else {
      modeVal = rawRecord.mode;
    }

    var categoryVal = null;
    if (modeVal === 'general') {
      if (rawRecord.category != null) {
        errors.push('通用模式 (general) 的 category 必须为 null');
      }
      categoryVal = null;
    } else if (modeVal === 'tool') {
      if (typeof rawRecord.category !== 'string' || !VALID_CATEGORIES[rawRecord.category]) {
        errors.push('工具模式 (tool) 缺少有效的 category (component/symbol/textStyle/filter)');
      } else {
        categoryVal = rawRecord.category;
      }
    }

    // 4. 正则表达式、修饰符与替换字符串（不 trim，原样保留反斜杠、换行、HTML/CSS/脚本文本、$ 与空串）
    var patternVal = '';
    if (typeof rawRecord.pattern !== 'string') {
      errors.push('pattern 缺失或不是字符串');
    } else if (!rawRecord.pattern) {
      errors.push('正则表达式 pattern 不能为空');
    } else if (rawRecord.pattern.length > LIMITS.MAX_PATTERN_LEN) {
      errors.push('正则表达式长度 (' + rawRecord.pattern.length + ') 超出安全及测试上限 (' + LIMITS.MAX_PATTERN_LEN + ')，已保留原始数据未截断、拒绝导入');
    } else {
      patternVal = rawRecord.pattern;
    }

    var flagsVal = 'g';
    if (rawRecord.flags !== undefined && rawRecord.flags !== null) {
      if (typeof rawRecord.flags !== 'string') {
        errors.push('flags 必须为字符串');
      } else if (rawRecord.flags.length > LIMITS.MAX_FLAGS_LEN) {
        errors.push('修饰符长度超出上限 (' + LIMITS.MAX_FLAGS_LEN + ')');
      } else {
        flagsVal = rawRecord.flags;
      }
    }

    var replacementVal = '';
    if (rawRecord.replacement !== undefined && rawRecord.replacement !== null) {
      if (typeof rawRecord.replacement !== 'string') {
        errors.push('replacement 必须为字符串');
      } else if (rawRecord.replacement.length > LIMITS.MAX_REPLACEMENT_LEN) {
        errors.push('替换模板长度 (' + rawRecord.replacement.length + ') 超出导入安全上限 (' + LIMITS.MAX_REPLACEMENT_LEN + ')，已保留原始数据未截断、拒绝导入');
      } else {
        replacementVal = rawRecord.replacement;
      }
    }

    // 5. 严格布尔字段校验（拒绝 "false"/"true"/数字等伪布尔值）
    var fileEnabled = false;
    if (rawRecord.enabled !== undefined) {
      if (typeof rawRecord.enabled !== 'boolean') {
        errors.push('enabled 字段必须为严格布尔值 (true 或 false)，不接受字符串或数字');
      } else {
        fileEnabled = rawRecord.enabled;
      }
    }

    var fileUserVisible = false;
    if (rawRecord.userVisible !== undefined) {
      if (typeof rawRecord.userVisible !== 'boolean') {
        errors.push('userVisible 字段必须为严格布尔值 (true 或 false)，不接受字符串或数字');
      } else {
        fileUserVisible = rawRecord.userVisible;
      }
    }

    // 6. 排序参考值校验
    var fileOrder = idx;
    if (rawRecord.order !== undefined && rawRecord.order !== null) {
      if (typeof rawRecord.order !== 'number' || !Number.isFinite(rawRecord.order)) {
        errors.push('order 字段必须为有限数字');
      } else {
        fileOrder = rawRecord.order;
      }
    }

    // 7. 公共语法校验（仅校验语法合法性，绝不执行正则匹配）
    var syntaxValid = false;
    if (typeof rawRecord.pattern === 'string' && rawRecord.pattern && typeof flagsVal === 'string') {
      var validator = global.validateRegexPattern;
      if (typeof validator === 'function') {
        var syn = validator(patternVal, flagsVal);
        if (!syn || !syn.valid) {
          errors.push('正则语法无效：' + ((syn && syn.error) || '解析失败'));
        } else {
          syntaxValid = true;
        }
      } else {
        try {
          new RegExp(patternVal, flagsVal);
          syntaxValid = true;
        } catch (reErr) {
          errors.push('正则语法无效：' + ((reErr && reErr.message) || '解析失败'));
        }
      }
    }

    // 8. toolOptions 与 captures 白名单校验
    var toolOptionsVal = null;
    if (modeVal === 'general') {
      if (rawRecord.toolOptions != null) {
        warnings.push('通用模式规则包含多余 toolOptions，已自动忽略');
      }
      toolOptionsVal = null;
    } else if (modeVal === 'tool' && categoryVal) {
      try {
        toolOptionsVal = validateToolOptionsWhitelist(categoryVal, rawRecord.toolOptions, warnings);
      } catch (toErr) {
        errors.push((toErr && toErr.message) || 'toolOptions 格式非法');
      }
      if (categoryVal === 'filter' && replacementVal !== '') {
        warnings.push('内容过滤规则包含非空替换模板，已按原样保留内容供核对');
      }
    }

    var capturesVal = [];
    try {
      capturesVal = validateImportedCaptures(rawRecord.captures);
    } catch (capErr) {
      errors.push((capErr && capErr.message) || 'captures 元数据格式非法');
    }

    // 9. Phase 9.3 captures 元数据一致性校对（仅作元数据清理，绝不将文件 captures 当作执行依据，绝不覆盖用户表达式）
    if (errors.length === 0 && syntaxValid && patternVal) {
      capturesVal = reconcileImportedCaptures({
        mode: modeVal,
        category: categoryVal,
        target: targetVal,
        pattern: patternVal,
        flags: flagsVal,
        toolOptions: toolOptionsVal,
        rawCaptures: capturesVal,
        warnings: warnings
      });
    }

    // 11.8 & 12-F8 导入兼容与安全策略：不自动激活 AI 输出联动及专属 CSS；不自动恢复另一业务的对象绑定；禁止静默截断
    var importedBinding = null;
    if (rawRecord.binding !== undefined && rawRecord.binding !== null) {
      if (typeof rawRecord.binding !== 'object' || Array.isArray(rawRecord.binding)) {
        errors.push('binding 字段必须为 JSON 对象');
      } else {
        var bBadKey = hasForbiddenProtoKeyOnSelf(rawRecord.binding);
        if (bBadKey) {
          errors.push('binding 包含禁止的原型属性 (' + bBadKey + ')');
        } else {
          var ibScope = String(rawRecord.binding.usageScope || 'global').trim();
          var ibTargets = rawRecord.binding.messageTargets && typeof rawRecord.binding.messageTargets === 'object' ? rawRecord.binding.messageTargets : {};
          var hasImportedIds = Array.isArray(rawRecord.binding.boundIds) && rawRecord.binding.boundIds.length > 0;
          if (hasImportedIds) {
            warnings.push('导入文件包含原始绑定对象 ID，已自动清空以避免跨业务串绑，请导入后重新选择绑定对象');
          }
          var needsRebindFlag = ibScope !== 'global';
          if (needsRebindFlag) {
            warnings.push('该规则使用范围非全局，导入后需重新绑定当前业务下的目标对象');
          }
          importedBinding = {
            usageScope: ibScope,
            boundIds: [],
            messageTargets: {
              aiReply: ibTargets.aiReply !== false,
              userMessage: ibTargets.userMessage === true,
              greeting: ibTargets.greeting === true
            },
            inheritStoryBindings: false,
            needsRebind: needsRebindFlag,
            bindingRevision: 1
          };
        }
      }
    }

    var importedAIOutput = null;
    var fileAiOutputEnabled = false;
    if (rawRecord.aiOutput !== undefined && rawRecord.aiOutput !== null) {
      if (typeof rawRecord.aiOutput !== 'object' || Array.isArray(rawRecord.aiOutput)) {
        errors.push('aiOutput 字段必须为 JSON 对象');
      } else {
        var aoBadKey = hasForbiddenProtoKeyOnSelf(rawRecord.aiOutput);
        if (aoBadKey) {
          errors.push('aiOutput 包含禁止的原型属性 (' + aoBadKey + ')');
        } else {
          var aoSrc = rawRecord.aiOutput;
          if (aoSrc.enabled !== undefined && typeof aoSrc.enabled !== 'boolean') {
            errors.push('aiOutput.enabled 必须为布尔值');
          }
          if (aoSrc.schemaVersion !== undefined && (typeof aoSrc.schemaVersion !== 'number' || aoSrc.schemaVersion > 1)) {
            warnings.push('aiOutput.schemaVersion (' + String(aoSrc.schemaVersion) + ') 高于当前支持版本 (1)，请核对字段完整性');
          }
          var aoUnknownKeys = [];
          var aoKeys = Object.keys(aoSrc);
          for (var aok = 0; aok < aoKeys.length; aok++) {
            if (!ALLOWED_AI_OUTPUT_KEYS[aoKeys[aok]]) aoUnknownKeys.push(aoKeys[aok]);
          }
          if (aoUnknownKeys.length > 0) {
            warnings.push('aiOutput 包含未识别扩展字段 (' + aoUnknownKeys.slice(0, 5).join(', ') + ')，已安全忽略');
          }

          function checkAoStringField(fieldKey, maxLen, label) {
            var v = aoSrc[fieldKey];
            if (v === undefined || v === null) return '';
            if (typeof v !== 'string') {
              errors.push('aiOutput.' + fieldKey + ' 必须为字符串');
              return '';
            }
            if (v.length > maxLen) {
              errors.push(label + '长度 (' + v.length + ') 超出安全上限 (' + maxLen + ' 字符)，已拒绝导入以防静默截断');
              return '';
            }
            return v;
          }

          var aoTemplate = checkAoStringField('template', LIMITS.MAX_AI_TEMPLATE_LEN, 'AI 输出模板');
          var aoTimingCond = checkAoStringField('timingCondition', LIMITS.MAX_AI_TIMING_CONDITION_LEN, 'AI 输出条件说明');
          var aoRequirements = checkAoStringField('requirements', LIMITS.MAX_AI_REQUIREMENTS_LEN, 'AI 输出内容要求');
          var aoConstraints = checkAoStringField('constraints', LIMITS.MAX_AI_CONSTRAINTS_LEN, 'AI 输出强制约束');
          var aoCustomInstruction = checkAoStringField('customInstruction', LIMITS.MAX_AI_CUSTOM_INSTRUCTION_LEN, 'AI 自定义指令正文');
          var aoOutputGroupRaw = checkAoStringField('outputGroup', LIMITS.MAX_AI_OUTPUT_GROUP_LEN, 'AI 输出分组名');
          var aoInitialState = checkAoStringField('initialStateExample', LIMITS.MAX_AI_INITIAL_STATE_LEN, 'AI 初始状态示例');

          var aoTiming = 'replyEnd';
          if (aoSrc.timing !== undefined && aoSrc.timing !== null) {
            if (typeof aoSrc.timing !== 'string') {
              errors.push('aiOutput.timing 必须为字符串');
            } else {
              var cleanTiming = aoSrc.timing.trim();
              if (cleanTiming && VALID_AI_TIMINGS[cleanTiming]) {
                aoTiming = cleanTiming;
              } else if (cleanTiming) {
                warnings.push('aiOutput.timing (' + cleanTiming + ') 不在预设列表中，已回退为 replyEnd');
              }
            }
          }

          var aoInstMode = 'structured';
          if (aoSrc.instructionMode !== undefined && aoSrc.instructionMode !== null) {
            if (aoSrc.instructionMode === 'custom' || aoSrc.instructionMode === 'structured') {
              aoInstMode = aoSrc.instructionMode;
            } else {
              errors.push('aiOutput.instructionMode 仅支持 structured 或 custom');
            }
          }

          fileAiOutputEnabled = aoSrc.enabled === true;
          if (fileAiOutputEnabled) {
            warnings.push('导入规则包含已启用的 AI 输出联动，出于安全策略已默认设为关闭，需手动确认后开启');
          }
          importedAIOutput = {
            enabled: false,
            template: aoTemplate,
            timing: aoTiming,
            timingCondition: aoTimingCond,
            requirements: aoRequirements,
            constraints: aoConstraints,
            customInstruction: aoCustomInstruction,
            instructionMode: aoInstMode,
            outputGroup: aoOutputGroupRaw.trim(),
            initialStateExample: aoInitialState,
            revision: 1,
            schemaVersion: 1
          };
        }
      }
    }

    var impLocalCss = '';
    if (rawRecord.localCss !== undefined && rawRecord.localCss !== null) {
      if (typeof rawRecord.localCss !== 'string') {
        errors.push('localCss 必须为字符串');
      } else if (rawRecord.localCss.length > LIMITS.MAX_LOCAL_CSS_LEN) {
        errors.push('专属 CSS 长度 (' + rawRecord.localCss.length + ') 超出安全上限 (' + LIMITS.MAX_LOCAL_CSS_LEN + ' 字符)，已拒绝导入以防静默截断');
      } else {
        impLocalCss = rawRecord.localCss;
      }
    }

    var fileLocalCssEnabled = false;
    if (rawRecord.localCssEnabled !== undefined) {
      if (typeof rawRecord.localCssEnabled !== 'boolean') {
        errors.push('localCssEnabled 必须为布尔值');
      } else {
        fileLocalCssEnabled = rawRecord.localCssEnabled === true;
      }
    }
    if (fileLocalCssEnabled && impLocalCss.trim()) {
      warnings.push('导入规则包含已启用的专属 CSS，出于安全策略已默认设为关闭，需手动确认后开启');
    }

    var impUseGlobalCss = true;
    if (rawRecord.useGlobalCss !== undefined) {
      if (typeof rawRecord.useGlobalCss !== 'boolean') {
        errors.push('useGlobalCss 必须为布尔值');
      } else {
        impUseGlobalCss = rawRecord.useGlobalCss !== false;
      }
    }

    var valid = errors.length === 0;
    var normalizedRuleObj = valid ? {
      name: nameClean,
      description: descVal,
      mode: modeVal,
      category: categoryVal,
      target: targetVal,
      pattern: patternVal,
      flags: flagsVal,
      replacement: replacementVal,
      fileEnabled: fileEnabled,
      fileUserVisible: fileUserVisible,
      fileOrder: fileOrder,
      toolOptions: toolOptionsVal,
      captures: capturesVal,
      localCss: impLocalCss,
      localCssEnabled: false,
      fileLocalCssEnabled: fileLocalCssEnabled,
      useGlobalCss: impUseGlobalCss,
      fileAiOutputEnabled: fileAiOutputEnabled
    } : null;
    if (normalizedRuleObj && importedBinding) normalizedRuleObj.binding = importedBinding;
    if (normalizedRuleObj && importedAIOutput) normalizedRuleObj.aiOutput = importedAIOutput;
    return {
      index: idx,
      valid: valid,
      errors: errors,
      warnings: warnings,
      ignoredKeys: ignoredKeys,
      rawName: rawNameForDisplay,
      rule: normalizedRuleObj
    };
  }

  // 以实际 pattern/flags 解析结果为准，校对 captures（区分 XML 字段标签与 JS 命名捕获组，忽略过期或越界元数据）
  function reconcileImportedCaptures(ctx) {
    var toolsApi = global.AiWorkspaceRegexTools;
    if (!toolsApi || typeof toolsApi.parseRegexCaptures !== 'function') {
      return ctx.rawCaptures || [];
    }
    var parseRes = toolsApi.parseRegexCaptures(ctx.pattern, ctx.flags);
    if (!parseRes || !parseRes.ok) {
      return ctx.rawCaptures || [];
    }

    var parsedCaps = Array.isArray(parseRes.captures) ? parseRes.captures : [];
    var rawCaps = Array.isArray(ctx.rawCaptures) ? ctx.rawCaptures : [];
    var warnings = ctx.warnings || [];

    // 判断工具模式表达式是否仍与当前工具配置生成器一致（若已被手动修改，不得恢复旧生成器映射）
    var patternMatchesToolGen = false;
    var genCapsByIdx = {};
    if (ctx.mode === 'tool' && ctx.category && typeof toolsApi.generateRegexFromTool === 'function') {
      var genOpts = Object.assign({}, ctx.toolOptions || {}, { flags: ctx.flags });
      var genRes = toolsApi.generateRegexFromTool({
        category: ctx.category,
        target: ctx.target,
        options: genOpts
      });
      if (genRes && genRes.ok && genRes.pattern === ctx.pattern) {
        patternMatchesToolGen = true;
        if (Array.isArray(genRes.captures)) {
          for (var gi = 0; gi < genRes.captures.length; gi++) {
            var gc = genRes.captures[gi];
            if (gc && Number.isFinite(Number(gc.index))) {
              genCapsByIdx[Number(gc.index)] = gc;
            }
          }
        }
      } else if (rawCaps.length > 0 && (ctx.category === 'component' || ctx.category === 'symbol')) {
        warnings.push('工具规则表达式已与生成器默认结果不一致，已忽略过期生成器字段映射并按实际正则捕获组重建');
      }
    }

    var rawByIdx = {};
    var ignoredOutOfRange = false;
    for (var ri = 0; ri < rawCaps.length; ri++) {
      var rc = rawCaps[ri];
      if (!rc) continue;
      if (rc.index < 1 || rc.index > parsedCaps.length) {
        ignoredOutOfRange = true;
        continue;
      }
      if (!rawByIdx[rc.index]) rawByIdx[rc.index] = rc;
    }
    if (ignoredOutOfRange) {
      warnings.push('已忽略与表达式实际捕获组数量 (' + parsedCaps.length + ') 不一致的过期 captures 元数据');
    }

    var nameMismatchWarned = false;
    var reconciled = [];
    for (var pi = 0; pi < parsedCaps.length; pi++) {
      var pc = parsedCaps[pi];
      var idxNum = Number(pc.index);
      var actualJsNamed = pc.name || null;
      var genMeta = patternMatchesToolGen ? genCapsByIdx[idxNum] : null;
      var fileMeta = rawByIdx[idxNum] || null;

      if (fileMeta && fileMeta.name != null && fileMeta.name !== actualJsNamed && !nameMismatchWarned) {
        nameMismatchWarned = true;
        warnings.push('captures 中的命名捕获组标识与表达式实际 (?<name>...) 定义不一致，已按表达式实际结果修正');
      }

      var cleanFieldName = null;
      var cleanLabel = pc.label || ('捕获组 #' + idxNum);

      if (genMeta) {
        cleanFieldName = genMeta.fieldName || actualJsNamed || null;
        cleanLabel = genMeta.label || cleanLabel;
      } else if (patternMatchesToolGen && fileMeta) {
        cleanFieldName = fileMeta.fieldName || actualJsNamed || null;
        cleanLabel = fileMeta.label || cleanLabel;
      } else if (actualJsNamed) {
        cleanFieldName = actualJsNamed;
      }

      reconciled.push({
        index: idxNum,
        fieldName: cleanFieldName,
        label: cleanLabel,
        name: actualJsNamed // 严格来自 parseRegexCaptures，绝不把 XML fieldName 当作 JS 命名捕获组
      });
    }

    return reconciled;
  }

  // ===== 规范化比较与冲突检测 =====

  function canonicalJsonString(val) {
    if (val === null) return 'null';
    if (typeof val !== 'object') return JSON.stringify(val);
    if (Array.isArray(val)) {
      return '[' + val.map(canonicalJsonString).join(',') + ']';
    }
    var keys = Object.keys(val).sort();
    var parts = [];
    for (var i = 0; i < keys.length; i++) {
      var k = keys[i];
      if (val[k] === undefined) continue;
      parts.push(JSON.stringify(k) + ':' + canonicalJsonString(val[k]));
    }
    return '{' + parts.join(',') + '}';
  }

  function isSameBehavior(a, b) {
    return String(a.pattern || '') === String(b.pattern || '') &&
      String(a.flags || '') === String(b.flags || '') &&
      String(a.replacement || '') === String(b.replacement || '');
  }

  function normalizeStyleCompareObj(r) {
    return {
      localCss: typeof (r && r.localCss) === 'string' ? r.localCss : '',
      useGlobalCss: r ? (r.useGlobalCss !== false) : true
    };
  }

  function normalizeAiOutputCompareObj(r) {
    if (!r || !r.aiOutput || typeof r.aiOutput !== 'object') return null;
    var ao = r.aiOutput;
    var hasAny = !!(
      ao.enabled === true ||
      r.fileAiOutputEnabled === true ||
      ao.template ||
      ao.timingCondition ||
      ao.requirements ||
      ao.constraints ||
      ao.customInstruction ||
      ao.outputGroup ||
      ao.initialStateExample ||
      ao.instructionMode === 'custom'
    );
    if (!hasAny && ao.timing === 'replyEnd') return null;
    return {
      template: ao.template != null ? String(ao.template) : '',
      timing: String(ao.timing || 'replyEnd').trim(),
      timingCondition: ao.timingCondition != null ? String(ao.timingCondition) : '',
      requirements: ao.requirements != null ? String(ao.requirements) : '',
      constraints: ao.constraints != null ? String(ao.constraints) : '',
      customInstruction: ao.customInstruction != null ? String(ao.customInstruction) : '',
      instructionMode: ao.instructionMode === 'custom' ? 'custom' : 'structured',
      outputGroup: ao.outputGroup != null ? String(ao.outputGroup).trim() : '',
      initialStateExample: ao.initialStateExample != null ? String(ao.initialStateExample) : ''
    };
  }

  function normalizeBindingCompareObj(r) {
    if (!r || !r.binding || typeof r.binding !== 'object') return null;
    var bt = r.binding.messageTargets && typeof r.binding.messageTargets === 'object' ? r.binding.messageTargets : {};
    return {
      usageScope: String(r.binding.usageScope || 'global').trim(),
      messageTargets: {
        aiReply: bt.aiReply !== false,
        userMessage: bt.userMessage === true,
        greeting: bt.greeting === true
      }
    };
  }

  function getRuleConfigDiffFields(a, b) {
    var diffs = [];
    if (String(a.pattern || '') !== String(b.pattern || '') || String(a.flags || '') !== String(b.flags || '')) {
      diffs.push('pattern');
    }
    if (String(a.replacement || '') !== String(b.replacement || '')) {
      diffs.push('replacement');
    }
    if (String(a.mode || 'general') !== String(b.mode || 'general') || (a.category || null) !== (b.category || null)) {
      diffs.push('mode');
    }
    if (String(a.target || '') !== String(b.target || '')) {
      diffs.push('target');
    }
    if (String(a.description || '') !== String(b.description || '')) {
      diffs.push('description');
    }
    if (canonicalJsonString(a.toolOptions || null) !== canonicalJsonString(b.toolOptions || null)) {
      diffs.push('toolOptions');
    }
    if (canonicalJsonString(a.captures || []) !== canonicalJsonString(b.captures || [])) {
      diffs.push('captures');
    }
    if (canonicalJsonString(normalizeStyleCompareObj(a)) !== canonicalJsonString(normalizeStyleCompareObj(b))) {
      diffs.push('localCss');
    }
    if (canonicalJsonString(normalizeAiOutputCompareObj(a)) !== canonicalJsonString(normalizeAiOutputCompareObj(b))) {
      diffs.push('aiOutput');
    }
    if (canonicalJsonString(normalizeBindingCompareObj(a)) !== canonicalJsonString(normalizeBindingCompareObj(b))) {
      diffs.push('binding');
    }
    return diffs;
  }

  function classifySameBehaviorDiffSubtype(diffs) {
    var hasStyle = diffs.indexOf('localCss') !== -1;
    var hasAi = diffs.indexOf('aiOutput') !== -1;
    if (hasStyle && hasAi) return 'same_behavior_diff_style_and_ai_output';
    if (hasStyle) return 'same_behavior_diff_style';
    if (hasAi) return 'same_behavior_diff_ai_output';
    if (diffs.length > 0) return 'same_behavior_diff_meta';
    return 'exact_behavior_match';
  }

  function isSameFullConfig(a, b) {
    return getRuleConfigDiffFields(a, b).length === 0;
  }

  async function detectRegexImportConflicts(scope, parsedValidationResult) {
    var cleanScope = validateScopeStrict(scope);
    var vRes = parsedValidationResult && Array.isArray(parsedValidationResult.rawRules)
      ? parsedValidationResult
      : validateRegexImportPayload(parsedValidationResult);

    var service = getRegexDataService();
    var localRules;
    try {
      localRules = await service.listRegexRules(cleanScope);
    } catch (readErr) {
      throw createTransferError('STORAGE_READ_FAILED', '读取本地规则用于冲突检测失败：' + ((readErr && readErr.message) || '存储异常'));
    }
    if (!Array.isArray(localRules)) localRules = [];

    var normalizedItems = [];
    for (var i = 0; i < vRes.rawRules.length; i++) {
      normalizedItems.push(normalizeImportedRegexRule(vRes.rawRules[i], i));
    }

    var localSnapshotById = {};
    for (var li = 0; li < localRules.length; li++) {
      var lr = localRules[li];
      if (!lr || !lr.id) continue;
      localSnapshotById[lr.id] = {
        id: lr.id,
        name: lr.name,
        pattern: lr.pattern,
        flags: lr.flags,
        replacement: lr.replacement,
        mode: lr.mode,
        category: lr.category || null,
        enabled: !!lr.enabled,
        userVisible: !!lr.userVisible,
        localCssLen: typeof lr.localCss === 'string' ? lr.localCss.length : 0,
        localCssEnabled: lr.localCssEnabled === true,
        useGlobalCss: lr.useGlobalCss !== false,
        hasAiOutput: !!(lr.aiOutput && typeof lr.aiOutput === 'object'),
        order: Number(lr.order) || 0,
        updatedAt: lr.updatedAt || '',
        createdAt: lr.createdAt || ''
      };
    }

    var seenFileValid = [];
    var validCount = 0;
    var invalidCount = 0;
    var conflictCount = 0;

    for (var idx = 0; idx < normalizedItems.length; idx++) {
      var item = normalizedItems[idx];
      if (!item.valid || !item.rule) {
        invalidCount++;
        item.conflict = {
          hasConflict: false,
          hasLocalConflict: false,
          hasFileConflict: false,
          localType: 'none',
          detailKind: 'none',
          diffFields: [],
          fileType: 'none',
          sameNameCandidates: [],
          sameBehaviorCandidates: [],
          overwriteCandidates: [],
          fileSameNameIndices: [],
          fileDuplicateIndices: []
        };
        continue;
      }

      validCount++;
      var r = item.rule;

      // 1. 与当前目标 scope 本地已有规则比较（包含专属 CSS、AI 输出联动、绑定范围）
      var sameNameExact = [];
      var sameNameDiffContent = [];
      var diffNameSameBehavior = [];

      for (var k = 0; k < localRules.length; k++) {
        var local = localRules[k];
        if (!local || local.scope !== cleanScope) continue;
        var sameName = String(local.name || '') === r.name;
        var diffFields = getRuleConfigDiffFields(r, local);
        var exactCfg = diffFields.length === 0;
        var sameBeh = isSameBehavior(r, local);
        var matchKind = sameName
          ? (exactCfg ? 'exact_duplicate' : 'same_name_diff_content')
          : 'diff_name_same_behavior';
        var detailKind = exactCfg
          ? 'exact_duplicate'
          : (sameBeh ? classifySameBehaviorDiffSubtype(diffFields) : 'diff_content');

        var candInfo = {
          id: local.id,
          name: local.name,
          pattern: local.pattern,
          flags: local.flags,
          enabled: !!local.enabled,
          order: Number(local.order) || 0,
          updatedAt: local.updatedAt || '',
          matchKind: matchKind,
          detailKind: detailKind,
          diffFields: diffFields
        };

        if (sameName && exactCfg) {
          sameNameExact.push(candInfo);
        } else if (sameName) {
          sameNameDiffContent.push(candInfo);
        } else if (sameBeh) {
          diffNameSameBehavior.push(candInfo);
        }
      }

      var localType = 'none';
      var primaryDetailKind = 'none';
      var primaryDiffFields = [];
      if (sameNameExact.length > 0) {
        localType = 'exact_duplicate';
        primaryDetailKind = 'exact_duplicate';
      } else if (sameNameDiffContent.length > 0) {
        localType = 'same_name_diff_content';
        primaryDetailKind = sameNameDiffContent[0].detailKind || 'diff_content';
        primaryDiffFields = sameNameDiffContent[0].diffFields || [];
      } else if (diffNameSameBehavior.length > 0) {
        localType = 'diff_name_same_behavior';
        primaryDetailKind = diffNameSameBehavior[0].detailKind || 'exact_behavior_match';
        primaryDiffFields = diffNameSameBehavior[0].diffFields || [];
      }

      var sameNameCandidates = sameNameExact.concat(sameNameDiffContent);
      // 合并可选覆盖候选（同名优先，其次同行为），去重 id
      var overwriteCandidates = [];
      var seenCandId = {};
      var allCand = sameNameCandidates.concat(diffNameSameBehavior);
      for (var ci = 0; ci < allCand.length; ci++) {
        if (!seenCandId[allCand[ci].id]) {
          seenCandId[allCand[ci].id] = true;
          overwriteCandidates.push(allCand[ci]);
        }
      }

      // 2. 与同一文件内部前序有效规则比较
      var fileSameNameIndices = [];
      var fileDuplicateIndices = [];
      var fileSameBehIndices = [];
      for (var fi = 0; fi < seenFileValid.length; fi++) {
        var prev = seenFileValid[fi];
        if (prev.rule.name === r.name && isSameFullConfig(r, prev.rule)) {
          fileDuplicateIndices.push(prev.index);
        } else if (prev.rule.name === r.name) {
          fileSameNameIndices.push(prev.index);
        } else if (isSameBehavior(r, prev.rule)) {
          fileSameBehIndices.push(prev.index);
        }
      }

      var fileType = 'none';
      if (fileDuplicateIndices.length > 0) fileType = 'file_exact_duplicate';
      else if (fileSameNameIndices.length > 0) fileType = 'file_same_name';
      else if (fileSameBehIndices.length > 0) fileType = 'file_same_behavior';

      var hasLocalConflict = localType !== 'none';
      var hasFileConflict = fileType !== 'none';
      var hasConflict = hasLocalConflict || hasFileConflict;
      if (hasConflict) conflictCount++;

      item.conflict = {
        hasConflict: hasConflict,
        hasLocalConflict: hasLocalConflict,
        hasFileConflict: hasFileConflict,
        localType: localType,
        detailKind: primaryDetailKind,
        diffFields: primaryDiffFields,
        fileType: fileType,
        sameNameCandidates: sameNameCandidates,
        sameBehaviorCandidates: diffNameSameBehavior,
        overwriteCandidates: overwriteCandidates,
        fileSameNameIndices: fileSameNameIndices,
        fileDuplicateIndices: fileDuplicateIndices,
        fileSameBehaviorIndices: fileSameBehIndices
      };

      seenFileValid.push(item);
    }

    return {
      ok: true,
      targetScope: cleanScope,
      format: vRes.format,
      schemaVersion: vRes.schemaVersion,
      exportedAt: vRes.exportedAt,
      sourceScope: vRes.sourceScope,
      sourceScopeRaw: vRes.sourceScopeRaw,
      totalCount: normalizedItems.length,
      validCount: validCount,
      invalidCount: invalidCount,
      conflictCount: conflictCount,
      items: normalizedItems,
      localRulesCount: localRules.length,
      localSnapshotById: localSnapshotById
    };
  }

  function allocateCopyName(baseName, occupiedNamesMap) {
    var cleanBase = String(baseName || '').trim() || '导入规则';
    if (!occupiedNamesMap[cleanBase]) {
      return cleanBase;
    }
    var firstCopy = cleanBase + ' (副本)';
    if (firstCopy.length > LIMITS.MAX_RULE_NAME_LEN) {
      firstCopy = cleanBase.slice(0, LIMITS.MAX_RULE_NAME_LEN - 5) + ' (副本)';
    }
    if (!occupiedNamesMap[firstCopy]) {
      return firstCopy;
    }
    var n = 2;
    while (n < 999) {
      var suffix = ' (副本 ' + n + ')';
      var cand = cleanBase + suffix;
      if (cand.length > LIMITS.MAX_RULE_NAME_LEN) {
        cand = cleanBase.slice(0, Math.max(1, LIMITS.MAX_RULE_NAME_LEN - suffix.length)) + suffix;
      }
      if (!occupiedNamesMap[cand]) {
        return cand;
      }
      n++;
    }
    return cleanBase.slice(0, 120) + '_' + Date.now();
  }

  // 构建确定性的导入计划（不写入数据库）
  function buildRegexImportPlan(scope, analysis, options) {
    var cleanScope = validateScopeStrict(scope);
    if (!analysis || !Array.isArray(analysis.items)) {
      throw createTransferError('INVALID_ANALYSIS', '缺少合法的导入预检结果');
    }
    if (analysis.targetScope !== cleanScope) {
      throw createTransferError('SCOPE_MISMATCH', '导入计划目标业务与预检结果不一致');
    }

    var opts = options && typeof options === 'object' ? options : {};
    var decisions = opts.decisions && typeof opts.decisions === 'object' ? opts.decisions : {};
    var preserveEnabled = opts.preserveEnabled === true;
    var preserveVisible = opts.preserveVisible === true;
    var importOnlyValid = opts.importOnlyValid === true;

    if (analysis.validCount === 0) {
      throw createTransferError('NO_VALID_RULES', '文件中没有可导入的有效规则');
    }
    if (analysis.invalidCount > 0 && !importOnlyValid) {
      throw createTransferError('INVALID_RULES_REQUIRE_CONFIRM', '文件中存在无效规则，请勾选仅导入有效规则后再确认');
    }

    var occupiedNames = {};
    var snapshotMap = analysis.localSnapshotById || {};
    var snapIds = Object.keys(snapshotMap);
    for (var si = 0; si < snapIds.length; si++) {
      var sItem = snapshotMap[snapIds[si]];
      if (sItem && sItem.name) {
        occupiedNames[sItem.name] = true;
      }
    }

    var toCreate = [];
    var toOverwrite = [];
    var toSkip = [];
    var invalidItems = [];
    var chosenOverwriteTargets = {};
    var actionsByIndex = {};

    for (var i = 0; i < analysis.items.length; i++) {
      var item = analysis.items[i];
      if (!item.valid || !item.rule) {
        invalidItems.push({ index: item.index, name: item.rawName, errors: item.errors.slice() });
        actionsByIndex[item.index] = { action: 'invalid', finalName: item.rawName };
        continue;
      }

      var r = item.rule;
      var dec = decisions[item.index] && typeof decisions[item.index] === 'object' ? decisions[item.index] : {};
      var resolution = dec.resolution || 'copy';
      if (resolution !== 'copy' && resolution !== 'skip' && resolution !== 'overwrite') {
        resolution = 'copy';
      }

      // 若该条实际没有任何冲突却被传了 skip/overwrite：skip 仍允许跳过，overwrite 需要有效目标
      if (resolution === 'skip') {
        toSkip.push({ index: item.index, name: r.name });
        actionsByIndex[item.index] = { action: 'skip', finalName: r.name };
        continue;
      }

      var finalEnabled = preserveEnabled ? r.fileEnabled : false;
      var finalVisible = preserveVisible ? r.fileUserVisible : false;

      if (resolution === 'overwrite') {
        var targetId = dec.overwriteTargetId ? String(dec.overwriteTargetId).trim() : '';
        var cands = (item.conflict && item.conflict.overwriteCandidates) || [];
        if (cands.length === 0) {
          throw createTransferError('OVERWRITE_NO_CANDIDATE', '规则「' + r.name + '」在本地没有可覆盖的冲突规则');
        }
        // 即使只有一个唯一候选也要求界面或调用方显式指定 overwriteTargetId，禁止猜测覆盖目标
        if (!targetId) {
          throw createTransferError('OVERWRITE_TARGET_REQUIRED', '规则「' + r.name + '」选择了覆盖策略，请先指定要覆盖的本地规则');
        }
        var inCands = cands.some(function(c) { return c && c.id === targetId; });
        var targetSnap = snapshotMap[targetId];
        if (!inCands || !targetSnap) {
          throw createTransferError('OVERWRITE_TARGET_NOT_FOUND', '指定的覆盖目标规则不存在、非冲突候选或不属于当前业务');
        }
        // 确保禁止多条导入项同时覆盖同一个本地规则
        if (hasOwn(chosenOverwriteTargets, targetId)) {
          throw createTransferError('DUPLICATE_OVERWRITE_TARGET', '不能在同一次导入中让多条规则覆盖同一条本地规则「' + targetSnap.name + '」');
        }
        chosenOverwriteTargets[targetId] = item.index;

        // 覆盖已有规则时，默认将其停用（除非用户明确勾选保留文件启用状态）
        var overwriteEnabled = preserveEnabled ? r.fileEnabled : false;

        toOverwrite.push({
          index: item.index,
          targetId: targetId,
          targetBaseline: targetSnap,
          finalName: r.name,
          finalEnabled: overwriteEnabled,
          finalUserVisible: finalVisible,
          patch: {
            name: r.name,
            description: r.description,
            mode: r.mode,
            category: r.category,
            target: r.target,
            pattern: r.pattern,
            flags: r.flags,
            replacement: r.replacement,
            enabled: overwriteEnabled,
            userVisible: finalVisible,
            toolOptions: r.toolOptions ? clonePlainJsonValue(r.toolOptions, 0, []) : null,
            captures: r.captures ? r.captures.slice() : [],
            localCss: typeof r.localCss === 'string' ? r.localCss : '',
            localCssEnabled: false,
            useGlobalCss: r.useGlobalCss !== false,
            aiOutput: r.aiOutput ? clonePlainJsonValue(r.aiOutput, 0, []) : null,
            binding: r.binding ? clonePlainJsonValue(r.binding, 0, []) : null
          }
        });
        occupiedNames[r.name] = true;
        actionsByIndex[item.index] = {
          action: 'overwrite',
          finalName: r.name,
          overwriteTargetId: targetId,
          overwriteTargetName: targetSnap.name,
          finalEnabled: overwriteEnabled,
          finalUserVisible: finalVisible
        };
        continue;
      }

      // 默认：保留副本（若存在同名本地规则或同名文件内规则，自动生成“副本”后缀名；否则保留原名）
      var hasNameCollision = !!occupiedNames[r.name];
      var finalName = hasNameCollision ? allocateCopyName(r.name, occupiedNames) : r.name;
      occupiedNames[finalName] = true;

      toCreate.push({
        index: item.index,
        originalName: r.name,
        finalName: finalName,
        finalEnabled: finalEnabled,
        finalUserVisible: finalVisible,
        fileOrder: r.fileOrder,
        payload: {
          name: finalName,
          description: r.description,
          mode: r.mode,
          category: r.category,
          target: r.target,
          pattern: r.pattern,
          flags: r.flags,
          replacement: r.replacement,
          enabled: finalEnabled,
          userVisible: finalVisible,
          toolOptions: r.toolOptions ? clonePlainJsonValue(r.toolOptions, 0, []) : null,
          captures: r.captures ? r.captures.slice() : [],
          localCss: typeof r.localCss === 'string' ? r.localCss : '',
          localCssEnabled: false,
          useGlobalCss: r.useGlobalCss !== false,
          aiOutput: r.aiOutput ? clonePlainJsonValue(r.aiOutput, 0, []) : null,
          binding: r.binding ? clonePlainJsonValue(r.binding, 0, []) : null
        }
      });

      actionsByIndex[item.index] = {
        action: 'copy',
        finalName: finalName,
        renamedFromConflict: finalName !== r.name,
        finalEnabled: finalEnabled,
        finalUserVisible: finalVisible
      };
    }

    // 保持文件中规则之间的相对顺序（对新增项按原数组顺序追加即可）
    return {
      planVersion: 1,
      targetScope: cleanScope,
      localSnapshotById: snapshotMap,
      preserveEnabled: preserveEnabled,
      preserveVisible: preserveVisible,
      toCreate: toCreate,
      toOverwrite: toOverwrite,
      toSkip: toSkip,
      invalidItems: invalidItems,
      actionsByIndex: actionsByIndex,
      plannedWriteCount: toCreate.length + toOverwrite.length
    };
  }

  // 安全提交导入计划：预检覆盖目标新鲜度 -> 逐条经 AiWorkspaceRegex 写入 -> 支持不重复提交已写入项及真实部分失败回报
  async function commitRegexImportPlan(scope, plan, options) {
    var cleanScope = validateScopeStrict(scope);
    if (!plan || typeof plan !== 'object' || plan.targetScope !== cleanScope) {
      throw createTransferError('SCOPE_MISMATCH', '导入计划缺失或与目标业务作用域不匹配');
    }

    var opts = options && typeof options === 'object' ? options : {};
    var shouldAbort = typeof opts.shouldAbort === 'function' ? opts.shouldAbort : function() { return false; };
    var alreadyCommittedIndexes = opts.committedIndexes && typeof opts.committedIndexes === 'object'
      ? opts.committedIndexes
      : {};

    var service = getRegexDataService();
    if (typeof service.createRegexRule !== 'function' || typeof service.updateRegexRule !== 'function') {
      throw createTransferError('STORAGE_UNAVAILABLE', '当前正则数据服务不支持创建或更新规则');
    }

    if (shouldAbort()) {
      throw createTransferError('IMPORT_ABORTED', '导入任务已取消或页面已切换');
    }

    // 确认写入前重新检查本地规则状态（防止确认弹窗停留期间覆盖目标被修改或删除）
    var currentLocalRules;
    try {
      currentLocalRules = await service.listRegexRules(cleanScope);
    } catch (readErr) {
      throw createTransferError('STORAGE_READ_FAILED', '写入前复核本地规则状态失败：' + ((readErr && readErr.message) || '存储异常'));
    }

    var currentById = {};
    for (var ci = 0; ci < currentLocalRules.length; ci++) {
      var cr = currentLocalRules[ci];
      if (cr && cr.id) currentById[cr.id] = cr;
    }

    for (var oi = 0; oi < plan.toOverwrite.length; oi++) {
      var owItem = plan.toOverwrite[oi];
      if (alreadyCommittedIndexes[owItem.index]) continue;
      var latestTarget = currentById[owItem.targetId];
      var baseline = owItem.targetBaseline;
      if (!latestTarget) {
        throw createTransferError('PLAN_STALE_CONFLICT_CHANGED', '目标覆盖规则「' + (baseline ? baseline.name : owItem.targetId) + '」已被删除，请重新核对冲突后再导入');
      }
      if (
        baseline &&
        (String(latestTarget.updatedAt || '') !== String(baseline.updatedAt || '') ||
          String(latestTarget.name || '') !== String(baseline.name || '') ||
          String(latestTarget.pattern || '') !== String(baseline.pattern || ''))
      ) {
        throw createTransferError('PLAN_STALE_CONFLICT_CHANGED', '本地规则「' + latestTarget.name + '」在确认期间发生了变更，请重新检查后再导入');
      }
    }

    if (shouldAbort()) {
      throw createTransferError('IMPORT_ABORTED', '导入任务已取消或页面已关闭');
    }

    // 合并待写操作，按照文件原顺序执行新增/覆盖（逐条经 createRegexRule / updateRegexRule 写入，绝不清空库）
    var writeTasks = [];
    for (var a = 0; a < plan.toCreate.length; a++) {
      writeTasks.push({ kind: 'create', index: plan.toCreate[a].index, item: plan.toCreate[a] });
    }
    for (var b = 0; b < plan.toOverwrite.length; b++) {
      writeTasks.push({ kind: 'overwrite', index: plan.toOverwrite[b].index, item: plan.toOverwrite[b] });
    }
    writeTasks.sort(function(x, y) { return x.index - y.index; });

    var addedCount = 0;
    var overwrittenCount = 0;
    var failedItems = [];
    var newCommittedIndexes = Object.assign({}, alreadyCommittedIndexes);

    for (var w = 0; w < writeTasks.length; w++) {
      var task = writeTasks[w];
      if (newCommittedIndexes[task.index]) {
        // 避免重试时重复写入已提交的条目
        continue;
      }
      if (shouldAbort()) {
        failedItems.push({
          index: task.index,
          name: task.item.finalName,
          message: '任务在写入过程中被中止（此前已写入条目保留在规则库中）'
        });
        break;
      }
      try {
        if (task.kind === 'create') {
          await service.createRegexRule(cleanScope, task.item.payload);
          addedCount++;
        } else {
          await service.updateRegexRule(cleanScope, task.item.targetId, task.item.patch);
          overwrittenCount++;
        }
        newCommittedIndexes[task.index] = true;
      } catch (writeErr) {
        failedItems.push({
          index: task.index,
          name: task.item.finalName,
          message: (writeErr && writeErr.message) || '存储写入失败'
        });
      }
    }

    return {
      ok: failedItems.length === 0,
      partialFailure: failedItems.length > 0 && (addedCount > 0 || overwrittenCount > 0),
      atomic: false, // 明确说明浏览器 IndexedDB 逐条写入不宣称跨记录原子回滚
      scope: cleanScope,
      addedCount: addedCount,
      overwrittenCount: overwrittenCount,
      skippedCount: plan.toSkip.length,
      invalidCount: plan.invalidItems.length,
      failedCount: failedItems.length,
      failedItems: failedItems,
      committedIndexes: newCommittedIndexes
    };
  }

  // ===== Phase 9.3 批量安全删除（确认前复核、逐条 deleteRegexRule、部分失败保留勾选以供重试） =====
  async function batchDeleteRegexRules(scope, selectedIds, options) {
    var cleanScope = validateScopeStrict(scope);
    if (!Array.isArray(selectedIds) || selectedIds.length === 0) {
      throw createTransferError('NO_RULES_SELECTED', '请先选择要删除的正则规则');
    }

    var opts = options && typeof options === 'object' ? options : {};
    var snapshotById = opts.snapshotById && typeof opts.snapshotById === 'object' ? opts.snapshotById : null;
    var shouldAbort = typeof opts.shouldAbort === 'function' ? opts.shouldAbort : function() { return false; };

    var uniqueIdMap = {};
    var uniqueIds = [];
    for (var i = 0; i < selectedIds.length; i++) {
      var sid = String(selectedIds[i] == null ? '' : selectedIds[i]).trim();
      if (!sid || uniqueIdMap[sid]) continue;
      uniqueIdMap[sid] = true;
      uniqueIds.push(sid);
    }
    if (uniqueIds.length === 0) {
      throw createTransferError('NO_RULES_SELECTED', '请先选择要删除的正则规则');
    }

    var service = getRegexDataService();
    if (typeof service.deleteRegexRule !== 'function') {
      throw createTransferError('STORAGE_UNAVAILABLE', '当前正则数据服务不支持删除操作');
    }

    if (shouldAbort()) {
      throw createTransferError('DELETE_ABORTED', '批量删除已取消或页面已切换');
    }

    var currentList;
    try {
      currentList = await service.listRegexRules(cleanScope);
    } catch (readErr) {
      throw createTransferError('STORAGE_READ_FAILED', '删除前核对规则列表失败：' + ((readErr && readErr.message) || '存储异常'));
    }

    var currentById = {};
    for (var ci = 0; ci < currentList.length; ci++) {
      var cr = currentList[ci];
      if (cr && cr.id && cr.scope === cleanScope) {
        currentById[cr.id] = cr;
      }
    }

    // 确认前校验：所有选中项必须依然存在、属于当前 scope，且内容未在弹窗等待期间发生变化
    var verifiedTargets = [];
    for (var ti = 0; ti < uniqueIds.length; ti++) {
      var tid = uniqueIds[ti];
      var latest = currentById[tid];
      if (!latest) {
        throw createTransferError('DELETE_SELECTION_CHANGED', '部分选中规则已不存在或不属于当前业务，请重新核对后再删除');
      }
      if (snapshotById && snapshotById[tid]) {
        var snap = snapshotById[tid];
        if (
          String(latest.updatedAt || '') !== String(snap.updatedAt || '') ||
          String(latest.name || '') !== String(snap.name || '') ||
          String(latest.pattern || '') !== String(snap.pattern || '')
        ) {
          throw createTransferError('DELETE_SELECTION_CHANGED', '规则「' + latest.name + '」在确认期间发生了变更，请重新核对后再删除');
        }
      }
      verifiedTargets.push({ id: tid, name: latest.name || tid });
    }

    var deletedIds = [];
    var failedIds = [];
    var failedItems = [];
    var aborted = false;

    for (var d = 0; d < verifiedTargets.length; d++) {
      var item = verifiedTargets[d];
      if (shouldAbort()) {
        aborted = true;
        for (var rem = d; rem < verifiedTargets.length; rem++) {
          var remItem = verifiedTargets[rem];
          failedIds.push(remItem.id);
          failedItems.push({
            id: remItem.id,
            name: remItem.name,
            message: '页面已切换或任务中止（此前已删除项保留结果，未声明回滚）'
          });
        }
        break;
      }
      try {
        var delRes = await service.deleteRegexRule(cleanScope, item.id);
        if (delRes) {
          deletedIds.push(item.id);
        } else {
          failedIds.push(item.id);
          failedItems.push({
            id: item.id,
            name: item.name,
            message: '规则不存在、已被移除或作用域校验未通过'
          });
        }
      } catch (delErr) {
        failedIds.push(item.id);
        failedItems.push({
          id: item.id,
          name: item.name,
          message: (delErr && delErr.message) || '存储删除失败'
        });
      }
    }

    return {
      ok: failedItems.length === 0 && !aborted,
      atomic: false,
      aborted: aborted,
      scope: cleanScope,
      requestedCount: verifiedTargets.length,
      deletedCount: deletedIds.length,
      failedCount: failedItems.length,
      deletedIds: deletedIds,
      failedIds: failedIds,
      failedItems: failedItems
    };
  }

  // ===== Phase 12-F8：全局 CSS 与 CSS 样式库独立导入导出协议 =====

  function buildCssExportFilename(scope, exportType, styleName, ext, dateObj) {
    var label = getScopeLabel(scope);
    var stamp = formatLocalDateStamp(dateObj);
    if (ext === '.css') {
      var cssBase = styleName ? sanitizeFilenameSegment(styleName, '样式', 48) : '基础全局CSS';
      return label + '-CSS-' + cssBase + '-' + stamp + '.css';
    }
    if (exportType === 'single') {
      var sBase = sanitizeFilenameSegment(styleName || '未命名样式', '未命名样式', 48);
      return label + '-CSS样式-' + sBase + '-' + stamp + '.json';
    }
    if (exportType === 'enabled_collection') {
      var cnt = Math.max(0, Math.floor(Number(styleName) || 0));
      return label + '-已启用CSS集合-' + cnt + '个-' + stamp + '.json';
    }
    return label + '-CSS样式库-' + stamp + '.json';
  }

  function buildCssStyleEntryForExport(rawStyle, fallbackOrder) {
    if (!rawStyle || typeof rawStyle !== 'object') {
      throw createTransferError('CORRUPT_CSS_STYLE', 'CSS 样式记录无效');
    }
    var name = String(rawStyle.name || '').trim();
    if (!name) {
      throw createTransferError('CORRUPT_CSS_STYLE', 'CSS 样式缺少有效名称');
    }
    var desc = rawStyle.description != null
      ? String(rawStyle.description)
      : (rawStyle.note != null ? String(rawStyle.note) : '');
    var cssText = typeof rawStyle.css === 'string' ? rawStyle.css : '';
    var ord = Number(rawStyle.order);
    return {
      name: name,
      description: desc,
      css: cssText,
      enabled: rawStyle.enabled === true,
      order: Number.isFinite(ord) ? ord : (Number.isFinite(Number(fallbackOrder)) ? Number(fallbackOrder) : 0)
    };
  }

  function sortCssStylesForExport(styles) {
    return styles.slice().sort(function(a, b) {
      var oa = Number.isFinite(Number(a && a.order)) ? Number(a.order) : 0;
      var ob = Number.isFinite(Number(b && b.order)) ? Number(b.order) : 0;
      if (oa !== ob) return oa - ob;
      return String((a && a.createdAt) || '').localeCompare(String((b && b.createdAt) || ''));
    });
  }

  function buildCssLibraryExportPayload(scope, options) {
    var cleanScope = validateScopeStrict(scope);
    var opts = options && typeof options === 'object' ? options : {};
    var exportType = String(opts.exportType || 'library').trim();
    if (CSS_EXPORT_TYPES.indexOf(exportType) === -1) {
      throw createTransferError('INVALID_CSS_EXPORT_TYPE', '不支持的 CSS 导出类型：' + exportType);
    }
    var exportedAt = (typeof opts.exportedAt === 'string' && opts.exportedAt)
      ? opts.exportedAt
      : new Date().toISOString();

    var stylesOut = [];
    var baseCssOut = null;

    if (exportType === 'single') {
      if (!opts.style || typeof opts.style !== 'object') {
        throw createTransferError('EMPTY_CSS_STYLE', '没有可导出的当前样式');
      }
      var singleEntry = buildCssStyleEntryForExport(opts.style, 0);
      singleEntry.order = 0;
      stylesOut.push(singleEntry);
    } else if (exportType === 'enabled_collection') {
      var allForEnabled = Array.isArray(opts.styles) ? opts.styles : [];
      var filteredEnabled = sortCssStylesForExport(allForEnabled.filter(function(s) {
        return s && s.enabled === true && (!s.scope || s.scope === cleanScope);
      }));
      for (var ei = 0; ei < filteredEnabled.length; ei++) {
        var entryE = buildCssStyleEntryForExport(filteredEnabled[ei], ei);
        entryE.order = ei;
        stylesOut.push(entryE);
      }
      if (opts.baseCss && opts.baseCss.enabled === true && typeof opts.baseCss.css === 'string' && opts.baseCss.css.trim()) {
        baseCssOut = {
          code: opts.baseCss.css,
          enabled: true
        };
      }
      if (stylesOut.length === 0 && !baseCssOut) {
        throw createTransferError('EMPTY_ENABLED_CSS', '当前业务暂无已启用的全局 CSS 或样式库条目');
      }
    } else {
      var rawBase = opts.baseCss && typeof opts.baseCss === 'object' ? opts.baseCss : { css: '', enabled: false };
      baseCssOut = {
        code: typeof rawBase.css === 'string' ? rawBase.css : (typeof rawBase.code === 'string' ? rawBase.code : ''),
        enabled: rawBase.enabled === true
      };
      var allStyles = Array.isArray(opts.styles) ? opts.styles : [];
      var scopedAll = sortCssStylesForExport(allStyles.filter(function(s) {
        return s && (!s.scope || s.scope === cleanScope);
      }));
      for (var li = 0; li < scopedAll.length; li++) {
        var entryL = buildCssStyleEntryForExport(scopedAll[li], li);
        entryL.order = li;
        stylesOut.push(entryL);
      }
    }

    var payload = {
      format: CSS_EXPORT_FORMAT,
      schemaVersion: CSS_EXPORT_SCHEMA_VERSION,
      sourceScope: cleanScope,
      exportType: exportType,
      exportedAt: exportedAt,
      styles: stylesOut
    };
    if (baseCssOut) {
      payload.baseCss = baseCssOut;
    }

    var jsonText;
    try {
      jsonText = JSON.stringify(payload, null, 2);
    } catch (_) {
      throw createTransferError('JSON_SERIALIZE_FAILED', 'CSS 导出文件 JSON 序列化失败');
    }
    var byteLength = getUtf8ByteLength(jsonText);
    if (byteLength > LIMITS.MAX_CSS_EXPORT_FILE_BYTES) {
      throw createTransferError('EXPORT_LIMIT_EXCEEDED', 'CSS 导出文件总体积超出上限 (5 MiB)');
    }

    return {
      payload: payload,
      jsonText: jsonText,
      byteLength: byteLength,
      styleCount: stylesOut.length,
      hasBaseCss: !!baseCssOut
    };
  }

  function exportCurrentCssFile(scope, cssText, label, options) {
    var cleanScope = validateScopeStrict(scope);
    var raw = typeof cssText === 'string' ? cssText : '';
    if (!raw.trim()) {
      throw createTransferError('EMPTY_CSS', '当前编辑器 CSS 为空，无法导出');
    }
    var byteLength = getUtf8ByteLength(raw);
    if (byteLength > LIMITS.MAX_CSS_EXPORT_FILE_BYTES) {
      throw createTransferError('EXPORT_LIMIT_EXCEEDED', 'CSS 文件体积超出上限 (5 MiB)');
    }
    var filename = buildCssExportFilename(cleanScope, 'raw', label || '', '.css', (options && options.date) || new Date());
    var dlRes = downloadTextExport(raw, filename, 'text/css;charset=utf-8', '.css');
    return {
      ok: true,
      scope: cleanScope,
      exportType: 'raw_css',
      filename: dlRes.filename,
      byteLength: dlRes.byteLength,
      charCount: raw.length
    };
  }

  function exportSingleCssStyle(scope, styleEntry, options) {
    var cleanScope = validateScopeStrict(scope);
    var built = buildCssLibraryExportPayload(cleanScope, {
      exportType: 'single',
      style: styleEntry,
      exportedAt: options && options.exportedAt
    });
    var filename = buildCssExportFilename(cleanScope, 'single', (styleEntry && styleEntry.name) || '未命名样式', '.json', new Date());
    var dlRes = downloadTextExport(built.jsonText, filename, 'application/json;charset=utf-8', '.json');
    return {
      ok: true,
      scope: cleanScope,
      exportType: 'single',
      filename: dlRes.filename,
      byteLength: dlRes.byteLength,
      styleCount: built.styleCount
    };
  }

  function exportEnabledCssStyles(scope, baseRec, allStyles, options) {
    var cleanScope = validateScopeStrict(scope);
    var built = buildCssLibraryExportPayload(cleanScope, {
      exportType: 'enabled_collection',
      baseCss: baseRec,
      styles: allStyles,
      exportedAt: options && options.exportedAt
    });
    var filename = buildCssExportFilename(cleanScope, 'enabled_collection', built.styleCount, '.json', new Date());
    var dlRes = downloadTextExport(built.jsonText, filename, 'application/json;charset=utf-8', '.json');
    return {
      ok: true,
      scope: cleanScope,
      exportType: 'enabled_collection',
      filename: dlRes.filename,
      byteLength: dlRes.byteLength,
      styleCount: built.styleCount,
      hasBaseCss: built.hasBaseCss
    };
  }

  function exportFullCssLibrary(scope, baseRec, allStyles, options) {
    var cleanScope = validateScopeStrict(scope);
    var built = buildCssLibraryExportPayload(cleanScope, {
      exportType: 'library',
      baseCss: baseRec,
      styles: allStyles,
      exportedAt: options && options.exportedAt
    });
    var filename = buildCssExportFilename(cleanScope, 'library', '', '.json', new Date());
    var dlRes = downloadTextExport(built.jsonText, filename, 'application/json;charset=utf-8', '.json');
    return {
      ok: true,
      scope: cleanScope,
      exportType: 'library',
      filename: dlRes.filename,
      byteLength: dlRes.byteLength,
      styleCount: built.styleCount,
      hasBaseCss: built.hasBaseCss
    };
  }

  function deriveStyleNameFromCssFilename(fileName) {
    var raw = String(fileName || '').trim();
    raw = raw.replace(/^.*[/\\]/, '');
    raw = raw.replace(/\.css$/i, '');
    raw = raw.replace(/[\u0000-\u001F\u007F]/g, '').trim();
    if (!raw) raw = '导入样式';
    if (raw.length > LIMITS.MAX_CSS_STYLE_NAME_LEN) {
      raw = raw.slice(0, LIMITS.MAX_CSS_STYLE_NAME_LEN).trim();
    }
    return raw || '导入样式';
  }

  function inspectCssSnippetDiagnostics(cssText) {
    var raw = typeof cssText === 'string' ? cssText : '';
    var previewApi = global.AiWorkspaceRegexPreview;
    if (previewApi && typeof previewApi.inspectGlobalCss === 'function') {
      return previewApi.inspectGlobalCss(raw);
    }
    var len = raw.length;
    var hasDanger = /@import\b|expression\s*\(|javascript\s*:|vbscript\s*:/i.test(raw);
    return {
      valid: len <= LIMITS.MAX_CSS_LEN,
      overLimit: len > LIMITS.MAX_CSS_LEN,
      empty: !raw.trim(),
      rawLength: len,
      sanitizedLength: raw.trim().length,
      ruleCount: (raw.match(/\{[^{}]*\}/g) || []).length,
      sanitizedCss: raw.trim(),
      blockingErrors: len > LIMITS.MAX_CSS_LEN ? ['CSS 长度超过上限 ' + LIMITS.MAX_CSS_LEN + ' 字符'] : [],
      securityWarnings: hasDanger ? ['检测到潜在危险 CSS 语法，渲染时将被安全净化拦截'] : [],
      unsupportedFeatures: [],
      warnings: []
    };
  }

  function parseCssImportText(rawText, fileName) {
    if (typeof rawText !== 'string') {
      throw createTransferError('INVALID_FILE_CONTENT', '文件内容无效');
    }
    var totalBytes = getUtf8ByteLength(rawText);
    if (totalBytes > LIMITS.MAX_CSS_IMPORT_FILE_BYTES) {
      throw createTransferError(
        'IMPORT_FILE_TOO_LARGE',
        '文件大小 (' + (totalBytes / (1024 * 1024)).toFixed(2) + ' MiB) 超出上限 (10 MiB)'
      );
    }
    var cleanFileName = String(fileName || 'import.css').trim() || 'import.css';
    var lowerName = cleanFileName.toLowerCase();
    var text = stripUtf8Bom(rawText);
    if (!text.trim()) {
      throw createTransferError('EMPTY_FILE', '导入文件为空');
    }

    var isJson = lowerName.slice(-5) === '.json';
    var isCss = lowerName.slice(-4) === '.css';
    if (!isJson && !isCss) {
      throw createTransferError('INVALID_FILE_TYPE', '请选择 .css 或符合协议的 .json CSS 样式文件');
    }

    if (isCss) {
      if (text.length > LIMITS.MAX_CSS_LEN) {
        throw createTransferError('CSS_OVER_LIMIT', 'CSS 文件长度 (' + text.length + ' 字符) 超出单样式上限 (' + LIMITS.MAX_CSS_LEN + ' 字符)，未静默截断');
      }
      return {
        fileKind: 'css',
        fileName: cleanFileName,
        byteLength: totalBytes,
        exportType: 'single',
        schemaVersion: 0,
        sourceScope: null,
        sourceScopeRaw: null,
        exportedAt: null,
        baseCss: null,
        styles: [{
          name: deriveStyleNameFromCssFilename(cleanFileName),
          description: '',
          css: text,
          enabled: false,
          order: 0
        }]
      };
    }

    var parsed;
    try {
      parsed = JSON.parse(text.trim());
    } catch (_) {
      throw createTransferError('INVALID_JSON', 'JSON 格式损坏，无法解析');
    }
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      throw createTransferError('INVALID_FORMAT', 'CSS 样式库 JSON 根节点必须为对象');
    }
    var rootBad = hasForbiddenProtoKeyOnSelf(parsed);
    if (rootBad) {
      throw createTransferError('UNSAFE_OBJECT_STRUCTURE', '检测到禁止的原型属性：' + rootBad);
    }
    if (parsed.format !== CSS_EXPORT_FORMAT) {
      throw createTransferError('UNSUPPORTED_FORMAT', '不支持的文件格式（仅支持 ai-workspace-regex-css 协议）');
    }
    if (typeof parsed.schemaVersion !== 'number' || CSS_SUPPORTED_IMPORT_VERSIONS.indexOf(parsed.schemaVersion) === -1) {
      throw createTransferError('UNSUPPORTED_VERSION', '不支持的 CSS 协议版本 (' + String(parsed.schemaVersion) + ')');
    }
    var exportType = String(parsed.exportType || 'library').trim();
    if (CSS_EXPORT_TYPES.indexOf(exportType) === -1) {
      throw createTransferError('INVALID_FORMAT', '未知的 CSS exportType：' + exportType);
    }
    if (!Array.isArray(parsed.styles)) {
      throw createTransferError('INVALID_FORMAT', 'CSS 导出文件缺少合法的 styles 数组');
    }
    if (parsed.styles.length > LIMITS.MAX_CSS_LIBRARY_STYLES) {
      throw createTransferError('IMPORT_LIMIT_EXCEEDED', '样式数量 (' + parsed.styles.length + ') 超出单库上限 (' + LIMITS.MAX_CSS_LIBRARY_STYLES + ')');
    }

    var baseCssObj = null;
    if (exportType !== 'single' && parsed.baseCss != null) {
      if (typeof parsed.baseCss !== 'object' || Array.isArray(parsed.baseCss)) {
        throw createTransferError('INVALID_FORMAT', 'baseCss 字段必须为对象');
      }
      var bcBad = hasForbiddenProtoKeyOnSelf(parsed.baseCss);
      if (bcBad) {
        throw createTransferError('UNSAFE_OBJECT_STRUCTURE', 'baseCss 包含禁止的原型属性：' + bcBad);
      }
      var rawBaseCode = parsed.baseCss.code !== undefined ? parsed.baseCss.code : parsed.baseCss.css;
      if (rawBaseCode !== undefined && rawBaseCode !== null && typeof rawBaseCode !== 'string') {
        throw createTransferError('INVALID_FIELD_TYPE', 'baseCss.code 必须为字符串');
      }
      var baseCode = rawBaseCode != null ? rawBaseCode : '';
      if (baseCode.length > LIMITS.MAX_CSS_LEN) {
        throw createTransferError('CSS_OVER_LIMIT', '基础全局 CSS 长度 (' + baseCode.length + ') 超出上限 (' + LIMITS.MAX_CSS_LEN + ' 字符)，未静默截断');
      }
      if (parsed.baseCss.enabled !== undefined && typeof parsed.baseCss.enabled !== 'boolean') {
        throw createTransferError('INVALID_FIELD_TYPE', 'baseCss.enabled 必须为布尔值');
      }
      baseCssObj = {
        code: baseCode,
        enabled: parsed.baseCss.enabled === true
      };
    } else if (exportType === 'single' && parsed.baseCss != null) {
      // 单样式文件禁止覆盖基础全局 CSS
      baseCssObj = null;
    }

    var rawStylesOut = [];
    for (var i = 0; i < parsed.styles.length; i++) {
      var st = parsed.styles[i];
      if (!st || typeof st !== 'object' || Array.isArray(st)) {
        throw createTransferError('INVALID_CSS_STYLE', 'styles[' + i + '] 必须为 JSON 对象');
      }
      var stBad = hasForbiddenProtoKeyOnSelf(st);
      if (stBad) {
        throw createTransferError('UNSAFE_OBJECT_STRUCTURE', '样式条目包含禁止的原型属性：' + stBad);
      }
      if (typeof st.name !== 'string' || !st.name.trim()) {
        throw createTransferError('INVALID_CSS_STYLE', 'styles[' + i + '] 缺少有效名称');
      }
      if (st.name.trim().length > LIMITS.MAX_CSS_STYLE_NAME_LEN) {
        throw createTransferError('IMPORT_FIELD_TOO_LONG', '样式名称「' + st.name.trim().slice(0, 20) + '」超过 ' + LIMITS.MAX_CSS_STYLE_NAME_LEN + ' 字符');
      }
      var descVal = st.description !== undefined ? st.description : st.note;
      if (descVal !== undefined && descVal !== null && typeof descVal !== 'string') {
        throw createTransferError('INVALID_FIELD_TYPE', '样式「' + st.name.trim() + '」备注必须为字符串');
      }
      var cleanDesc = descVal != null ? descVal : '';
      if (cleanDesc.length > LIMITS.MAX_CSS_STYLE_DESC_LEN) {
        throw createTransferError('IMPORT_FIELD_TOO_LONG', '样式「' + st.name.trim() + '」备注超过 ' + LIMITS.MAX_CSS_STYLE_DESC_LEN + ' 字符');
      }
      if (typeof st.css !== 'string') {
        throw createTransferError('INVALID_FIELD_TYPE', '样式「' + st.name.trim() + '」的 css 字段必须为字符串');
      }
      if (st.css.length > LIMITS.MAX_CSS_LEN) {
        throw createTransferError('CSS_OVER_LIMIT', '样式「' + st.name.trim() + '」CSS 长度 (' + st.css.length + ') 超出上限 (' + LIMITS.MAX_CSS_LEN + ' 字符)，未静默截断');
      }
      if (st.enabled !== undefined && typeof st.enabled !== 'boolean') {
        throw createTransferError('INVALID_FIELD_TYPE', '样式「' + st.name.trim() + '」的 enabled 必须为布尔值');
      }
      if (st.order !== undefined && (typeof st.order !== 'number' || !Number.isFinite(st.order))) {
        throw createTransferError('INVALID_FIELD_TYPE', '样式「' + st.name.trim() + '」的 order 必须为有限数字');
      }
      rawStylesOut.push({
        name: st.name.trim(),
        description: cleanDesc,
        css: st.css,
        enabled: st.enabled === true,
        order: typeof st.order === 'number' ? st.order : i
      });
    }

    if (rawStylesOut.length === 0 && !baseCssObj) {
      throw createTransferError('EMPTY_CSS_IMPORT', '导入文件中不包含任何样式或基础全局 CSS');
    }

    var srcRaw = parsed.sourceScope != null ? String(parsed.sourceScope).trim() : null;
    var srcScope = (srcRaw === 'zhiyu' || srcRaw === 'dream') ? srcRaw : null;

    return {
      fileKind: 'json',
      fileName: cleanFileName,
      byteLength: totalBytes,
      format: CSS_EXPORT_FORMAT,
      schemaVersion: parsed.schemaVersion,
      exportType: exportType,
      sourceScope: srcScope,
      sourceScopeRaw: srcRaw,
      exportedAt: typeof parsed.exportedAt === 'string' ? parsed.exportedAt : null,
      baseCss: baseCssObj,
      styles: rawStylesOut
    };
  }

  async function parseCssImportFile(file) {
    if (!file || typeof file !== 'object') {
      throw createTransferError('NO_FILE_SELECTED', '未选择导入文件');
    }
    var fileName = String(file.name || '').trim() || 'import.css';
    var lower = fileName.toLowerCase();
    var isAllowedExt = lower.slice(-4) === '.css' || lower.slice(-5) === '.json';
    if (!isAllowedExt) {
      throw createTransferError('INVALID_FILE_TYPE', '请选择 .css 或 .json 格式的 CSS 样式文件');
    }
    var fSize = Number(file.size);
    if (Number.isFinite(fSize) && fSize > LIMITS.MAX_CSS_IMPORT_FILE_BYTES) {
      throw createTransferError('IMPORT_FILE_TOO_LARGE', '文件大小超出上限 (10 MiB)，已停止读取');
    }
    var rawText;
    try {
      rawText = await readFileAsTextUtf8(file);
    } catch (readErr) {
      if (readErr && readErr.code) throw readErr;
      throw createTransferError('FILE_READ_FAILED', '读取文件失败：' + ((readErr && readErr.message) || 'IO 异常'));
    }
    return parseCssImportText(rawText, fileName);
  }

  function analyzeCssImport(scope, parsed, existingBaseRec, existingStyles) {
    var cleanScope = validateScopeStrict(scope);
    var localList = Array.isArray(existingStyles) ? existingStyles : [];
    var localBase = existingBaseRec && typeof existingBaseRec === 'object' ? existingBaseRec : { css: '', enabled: false };

    var totalChars = 0;
    var totalRules = 0;
    var totalBlockingErrors = 0;
    var totalSecurityWarnings = 0;
    var conflictCount = 0;
    var items = [];
    var seenNamesInFile = {};

    var baseAnalysis = null;
    if (parsed.baseCss) {
      var bInsp = inspectCssSnippetDiagnostics(parsed.baseCss.code || '');
      totalChars += bInsp.rawLength || 0;
      totalRules += bInsp.ruleCount || 0;
      totalBlockingErrors += (bInsp.blockingErrors || []).length;
      totalSecurityWarnings += (bInsp.securityWarnings || []).length;
      baseAnalysis = {
        code: parsed.baseCss.code || '',
        fileEnabled: parsed.baseCss.enabled === true,
        rawLength: bInsp.rawLength || 0,
        ruleCount: bInsp.ruleCount || 0,
        valid: !!bInsp.valid && !bInsp.overLimit,
        blockingErrors: bInsp.blockingErrors || [],
        securityWarnings: bInsp.securityWarnings || [],
        unsupportedFeatures: bInsp.unsupportedFeatures || []
      };
    }

    var incomingStyles = Array.isArray(parsed.styles) ? parsed.styles : [];
    for (var i = 0; i < incomingStyles.length; i++) {
      var s = incomingStyles[i];
      var insp = inspectCssSnippetDiagnostics(s.css || '');
      totalChars += insp.rawLength || 0;
      totalRules += insp.ruleCount || 0;
      totalBlockingErrors += (insp.blockingErrors || []).length;
      totalSecurityWarnings += (insp.securityWarnings || []).length;

      var sameNameCands = [];
      for (var li = 0; li < localList.length; li++) {
        var loc = localList[li];
        if (!loc || (loc.scope && loc.scope !== cleanScope)) continue;
        if (String(loc.name || '').trim() === s.name) {
          var isExact = String(loc.css || '') === String(s.css || '') && String(loc.note || '') === String(s.description || '');
          sameNameCands.push({
            id: loc.id,
            name: loc.name,
            enabled: loc.enabled === true,
            cssLength: typeof loc.css === 'string' ? loc.css.length : 0,
            matchKind: isExact ? 'exact_duplicate' : 'same_name_diff_css'
          });
        }
      }
      var hasFileDup = !!seenNamesInFile[s.name];
      seenNamesInFile[s.name] = true;
      var hasConflict = sameNameCands.length > 0 || hasFileDup;
      if (hasConflict) conflictCount++;

      items.push({
        index: i,
        name: s.name,
        description: s.description || '',
        css: s.css || '',
        fileEnabled: s.enabled === true,
        order: Number.isFinite(Number(s.order)) ? Number(s.order) : i,
        valid: !!insp.valid && !insp.overLimit,
        rawLength: insp.rawLength || 0,
        sanitizedLength: insp.sanitizedLength || 0,
        ruleCount: insp.ruleCount || 0,
        blockingErrors: insp.blockingErrors || [],
        securityWarnings: insp.securityWarnings || [],
        unsupportedFeatures: insp.unsupportedFeatures || [],
        hasConflict: hasConflict,
        hasFileDuplicateName: hasFileDup,
        conflictCandidates: sameNameCands
      });
    }

    var existingEnabledChars = 0;
    for (var ek = 0; ek < localList.length; ek++) {
      if (localList[ek] && localList[ek].enabled === true && typeof localList[ek].css === 'string') {
        existingEnabledChars += localList[ek].css.length;
      }
    }
    if (localBase.enabled === true && typeof localBase.css === 'string') {
      existingEnabledChars += localBase.css.length;
    }

    return {
      ok: true,
      targetScope: cleanScope,
      fileKind: parsed.fileKind,
      fileName: parsed.fileName,
      byteLength: parsed.byteLength,
      exportType: parsed.exportType,
      schemaVersion: parsed.schemaVersion,
      sourceScope: parsed.sourceScope,
      sourceScopeRaw: parsed.sourceScopeRaw,
      exportedAt: parsed.exportedAt,
      hasBaseCss: !!baseAnalysis,
      baseCss: baseAnalysis,
      items: items,
      styleCount: items.length,
      totalChars: totalChars,
      totalRules: totalRules,
      totalBlockingErrors: totalBlockingErrors,
      totalSecurityWarnings: totalSecurityWarnings,
      conflictCount: conflictCount,
      existingStylesCount: localList.length,
      existingEnabledChars: existingEnabledChars,
      localStylesSnapshot: localList.map(function(x) {
        return { id: x.id, name: x.name, enabled: x.enabled === true, cssLength: (x.css || '').length };
      })
    };
  }

  function allocateCssCopyName(baseName, occupiedMap) {
    var clean = String(baseName || '').trim() || '导入样式';
    if (!occupiedMap[clean]) return clean;
    var first = clean + ' (副本)';
    if (first.length > LIMITS.MAX_CSS_STYLE_NAME_LEN) {
      first = clean.slice(0, Math.max(1, LIMITS.MAX_CSS_STYLE_NAME_LEN - 5)) + ' (副本)';
    }
    if (!occupiedMap[first]) return first;
    for (var n = 2; n < 999; n++) {
      var sfx = ' (副本 ' + n + ')';
      var cand = clean + sfx;
      if (cand.length > LIMITS.MAX_CSS_STYLE_NAME_LEN) {
        cand = clean.slice(0, Math.max(1, LIMITS.MAX_CSS_STYLE_NAME_LEN - sfx.length)) + sfx;
      }
      if (!occupiedMap[cand]) return cand;
    }
    return clean.slice(0, 48) + '_' + Date.now();
  }

  function buildCssImportPlan(scope, analysis, options) {
    var cleanScope = validateScopeStrict(scope);
    if (!analysis || analysis.targetScope !== cleanScope) {
      throw createTransferError('SCOPE_MISMATCH', 'CSS 导入预检与目标业务不一致');
    }
    var opts = options && typeof options === 'object' ? options : {};
    var decisions = opts.decisions && typeof opts.decisions === 'object' ? opts.decisions : {};
    var preserveEnabled = opts.preserveEnabled === true;
    var importBaseCss = opts.importBaseCss === true && !!analysis.hasBaseCss;
    var nameOverrides = opts.nameOverrides && typeof opts.nameOverrides === 'object' ? opts.nameOverrides : {};
    var descOverrides = opts.descOverrides && typeof opts.descOverrides === 'object' ? opts.descOverrides : {};

    var occupiedNames = {};
    var snap = Array.isArray(analysis.localStylesSnapshot) ? analysis.localStylesSnapshot : [];
    for (var si = 0; si < snap.length; si++) {
      if (snap[si] && snap[si].name) occupiedNames[snap[si].name] = true;
    }

    var toCreate = [];
    var toOverwrite = [];
    var toSkip = [];
    var chosenOverwriteIds = {};
    var incomingEnabledChars = 0;
    var incomingEnabledRules = 0;

    for (var i = 0; i < analysis.items.length; i++) {
      var it = analysis.items[i];
      if (!it.valid) {
        toSkip.push({ index: it.index, name: it.name, reason: 'invalid' });
        continue;
      }
      var dec = decisions[it.index] && typeof decisions[it.index] === 'object' ? decisions[it.index] : {};
      var resMode = dec.resolution || 'copy';
      if (resMode !== 'copy' && resMode !== 'skip' && resMode !== 'overwrite') resMode = 'copy';
      if (resMode === 'skip') {
        toSkip.push({ index: it.index, name: it.name, reason: 'user_skip' });
        continue;
      }

      var customName = nameOverrides[it.index] !== undefined ? String(nameOverrides[it.index]).trim() : it.name;
      if (!customName) {
        throw createTransferError('EMPTY_NAME', '样式 #' + (it.index + 1) + ' 名称不能为空');
      }
      if (customName.length > LIMITS.MAX_CSS_STYLE_NAME_LEN) {
        throw createTransferError('IMPORT_FIELD_TOO_LONG', '样式名称超出 ' + LIMITS.MAX_CSS_STYLE_NAME_LEN + ' 字符');
      }
      var customDesc = descOverrides[it.index] !== undefined ? String(descOverrides[it.index]) : (it.description || '');
      if (customDesc.length > LIMITS.MAX_CSS_STYLE_DESC_LEN) {
        throw createTransferError('IMPORT_FIELD_TOO_LONG', '样式备注超出 ' + LIMITS.MAX_CSS_STYLE_DESC_LEN + ' 字符');
      }
      var finalEnabled = preserveEnabled ? (it.fileEnabled === true) : false;

      if (resMode === 'overwrite') {
        var targetId = dec.overwriteTargetId ? String(dec.overwriteTargetId).trim() : '';
        var cands = Array.isArray(it.conflictCandidates) ? it.conflictCandidates : [];
        if (!targetId || !cands.some(function(c) { return c && c.id === targetId; })) {
          throw createTransferError('OVERWRITE_TARGET_REQUIRED', '样式「' + it.name + '」选择了覆盖，但未指定有效目标样式');
        }
        if (hasOwn(chosenOverwriteIds, targetId)) {
          throw createTransferError('DUPLICATE_OVERWRITE_TARGET', '不能在同一批次中多次覆盖同一目标样式');
        }
        chosenOverwriteIds[targetId] = true;
        toOverwrite.push({
          index: it.index,
          targetId: targetId,
          finalName: customName,
          note: customDesc,
          css: it.css,
          enabled: finalEnabled
        });
        occupiedNames[customName] = true;
      } else {
        var finalName = occupiedNames[customName] ? allocateCssCopyName(customName, occupiedNames) : customName;
        occupiedNames[finalName] = true;
        toCreate.push({
          index: it.index,
          finalName: finalName,
          note: customDesc,
          css: it.css,
          enabled: finalEnabled,
          order: snap.length + toCreate.length
        });
      }

      if (finalEnabled) {
        incomingEnabledChars += it.rawLength || 0;
        incomingEnabledRules += it.ruleCount || 0;
      }
    }

    if (snap.length + toCreate.length > LIMITS.MAX_CSS_LIBRARY_STYLES) {
      throw createTransferError('PRESET_LIMIT', '导入后样式库数量超出上限（' + LIMITS.MAX_CSS_LIBRARY_STYLES + '）');
    }

    var baseCssAction = 'none';
    if (importBaseCss && analysis.baseCss) {
      if (!analysis.baseCss.valid) {
        throw createTransferError('GLOBAL_CSS_INVALID_SYNTAX', '文件中的基础全局 CSS 存在语法错误或超限，无法覆盖');
      }
      baseCssAction = 'overwrite';
      if (preserveEnabled && analysis.baseCss.fileEnabled) {
        incomingEnabledChars += analysis.baseCss.rawLength || 0;
        incomingEnabledRules += analysis.baseCss.ruleCount || 0;
      }
    }

    var projectedEnabledChars = (analysis.existingEnabledChars || 0) + incomingEnabledChars;
    return {
      targetScope: cleanScope,
      preserveEnabled: preserveEnabled,
      baseCssAction: baseCssAction,
      baseCssPayload: baseCssAction === 'overwrite'
        ? {
            css: analysis.baseCss.code,
            enabled: preserveEnabled ? (analysis.baseCss.fileEnabled === true) : false
          }
        : null,
      toCreate: toCreate,
      toOverwrite: toOverwrite,
      toSkip: toSkip,
      projectedEnabledChars: projectedEnabledChars,
      projectedEnabledRules: incomingEnabledRules,
      wouldExceedBudget: projectedEnabledChars > LIMITS.MAX_CSS_LEN,
      plannedWriteCount: toCreate.length + toOverwrite.length + (baseCssAction === 'overwrite' ? 1 : 0)
    };
  }

  async function commitCssImportPlan(scope, plan, options) {
    var cleanScope = validateScopeStrict(scope);
    if (!plan || plan.targetScope !== cleanScope) {
      throw createTransferError('SCOPE_MISMATCH', 'CSS 导入计划与目标业务不一致');
    }
    var opts = options && typeof options === 'object' ? options : {};
    var shouldAbort = typeof opts.shouldAbort === 'function' ? opts.shouldAbort : function() { return false; };
    var presetApi = global.AiWorkspaceRegexCssPresets;
    var storageApi = global.AiWorkspaceStorage;
    if (!presetApi || typeof presetApi.createPreset !== 'function' || typeof presetApi.savePreset !== 'function') {
      throw createTransferError('CSS_PRESET_SERVICE_UNAVAILABLE', 'CSS 样式库服务尚未就绪');
    }

    var addedCount = 0;
    var overwrittenCount = 0;
    var baseCssUpdated = false;
    var lastCreatedId = '';
    var failedItems = [];

    for (var ci = 0; ci < plan.toCreate.length; ci++) {
      if (shouldAbort()) break;
      var cItem = plan.toCreate[ci];
      try {
        var created = await presetApi.createPreset(cleanScope, {
          name: cItem.finalName,
          note: cItem.note,
          css: cItem.css,
          enabled: cItem.enabled === true,
          select: false
        });
        addedCount++;
        if (created && created.id) lastCreatedId = created.id;
      } catch (err) {
        failedItems.push({ index: cItem.index, name: cItem.finalName, message: (err && err.message) || '创建样式失败' });
      }
    }

    for (var oi = 0; oi < plan.toOverwrite.length; oi++) {
      if (shouldAbort()) break;
      var oItem = plan.toOverwrite[oi];
      try {
        await presetApi.savePreset(cleanScope, oItem.targetId, {
          name: oItem.finalName,
          note: oItem.note,
          css: oItem.css,
          enabled: oItem.enabled === true
        });
        overwrittenCount++;
        lastCreatedId = oItem.targetId;
      } catch (err) {
        failedItems.push({ index: oItem.index, name: oItem.finalName, message: (err && err.message) || '覆盖样式失败' });
      }
    }

    if (!shouldAbort() && plan.baseCssAction === 'overwrite' && plan.baseCssPayload) {
      if (!storageApi || typeof storageApi.saveRegexGlobalCss !== 'function') {
        failedItems.push({ index: -1, name: '基础全局 CSS', message: '全局 CSS 存储服务不可用' });
      } else {
        try {
          await storageApi.saveRegexGlobalCss(cleanScope, {
            css: plan.baseCssPayload.css,
            enabled: plan.baseCssPayload.enabled === true
          });
          baseCssUpdated = true;
        } catch (err) {
          failedItems.push({ index: -1, name: '基础全局 CSS', message: (err && err.message) || '保存基础全局 CSS 失败' });
        }
      }
    }

    return {
      ok: failedItems.length === 0,
      scope: cleanScope,
      addedCount: addedCount,
      overwrittenCount: overwrittenCount,
      skippedCount: plan.toSkip.length,
      baseCssUpdated: baseCssUpdated,
      lastAffectedId: lastCreatedId,
      failedCount: failedItems.length,
      failedItems: failedItems
    };
  }

  var api = {
    EXPORT_FORMAT: EXPORT_FORMAT,
    EXPORT_SCHEMA_VERSION: EXPORT_SCHEMA_VERSION,
    SUPPORTED_IMPORT_SCHEMA_VERSIONS: SUPPORTED_IMPORT_SCHEMA_VERSIONS.slice(),
    EXPORT_RULE_WHITELIST: EXPORT_RULE_WHITELIST.slice(),
    GLOBAL_CSS_DEPENDENCY_NOTICE: GLOBAL_CSS_DEPENDENCY_NOTICE,
    CSS_EXPORT_FORMAT: CSS_EXPORT_FORMAT,
    CSS_EXPORT_SCHEMA_VERSION: CSS_EXPORT_SCHEMA_VERSION,
    CSS_SUPPORTED_IMPORT_VERSIONS: CSS_SUPPORTED_IMPORT_VERSIONS.slice(),
    CSS_EXPORT_TYPES: CSS_EXPORT_TYPES.slice(),
    LIMITS: LIMITS,
    validateScopeStrict: validateScopeStrict,
    // 9.1 & 9.3 Export / Batch Delete APIs
    sanitizeExportRuleRecord: sanitizeExportRuleRecord,
    serializeRegexRules: serializeRegexRules,
    buildRegexExportPayload: buildRegexExportPayload,
    sanitizeFilenameSegment: sanitizeFilenameSegment,
    buildSingleRuleFilename: buildSingleRuleFilename,
    buildAllRulesFilename: buildAllRulesFilename,
    buildSelectedRulesFilename: buildSelectedRulesFilename,
    inspectExportCompatibilityWarnings: inspectExportCompatibilityWarnings,
    inspectGlobalCssDependencyWarnings: inspectGlobalCssDependencyWarnings,
    downloadTextExport: downloadTextExport,
    downloadRegexExport: downloadRegexExport,
    exportRegexRule: exportRegexRule,
    exportAllRegexRules: exportAllRegexRules,
    exportSelectedRegexRules: exportSelectedRegexRules,
    batchDeleteRegexRules: batchDeleteRegexRules,
    // 9.2 Import & Consistency APIs
    parseRegexImportText: parseRegexImportText,
    parseRegexImportFile: parseRegexImportFile,
    validateRegexImportPayload: validateRegexImportPayload,
    normalizeImportedRegexRule: normalizeImportedRegexRule,
    reconcileImportedCaptures: reconcileImportedCaptures,
    getRuleConfigDiffFields: getRuleConfigDiffFields,
    detectRegexImportConflicts: detectRegexImportConflicts,
    buildRegexImportPlan: buildRegexImportPlan,
    commitRegexImportPlan: commitRegexImportPlan,
    // 12-F8 Global CSS & Style Library Import/Export APIs
    buildCssExportFilename: buildCssExportFilename,
    buildCssLibraryExportPayload: buildCssLibraryExportPayload,
    exportCurrentCssFile: exportCurrentCssFile,
    exportSingleCssStyle: exportSingleCssStyle,
    exportEnabledCssStyles: exportEnabledCssStyles,
    exportFullCssLibrary: exportFullCssLibrary,
    deriveStyleNameFromCssFilename: deriveStyleNameFromCssFilename,
    inspectCssSnippetDiagnostics: inspectCssSnippetDiagnostics,
    parseCssImportText: parseCssImportText,
    parseCssImportFile: parseCssImportFile,
    analyzeCssImport: analyzeCssImport,
    buildCssImportPlan: buildCssImportPlan,
    commitCssImportPlan: commitCssImportPlan
  };

  global.AiWorkspaceRegexTransfer = api;
})(typeof window !== 'undefined' ? window : globalThis);
