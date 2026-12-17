// ai-workspace-regex-transfer.js — 知屿/织梦公共正则规则导入导出文件处理模块 (Phase 9.1 仅开放导出)
(function(global) {
  'use strict';

  var EXPORT_FORMAT = 'ai-workspace-regex';
  var EXPORT_SCHEMA_VERSION = 1; // 导出文件格式版本（区别于数据库记录版本 rule.schemaVersion）

  var LIMITS = {
    MAX_EXPORT_RULES: 500,
    MAX_SINGLE_RULE_BYTES: 524288,   // 512 KiB UTF-8
    MAX_EXPORT_FILE_BYTES: 5242880,  // 5 MiB UTF-8
    MIN_EXPORT_COOLDOWN_MS: 450
  };

  var VALID_CATEGORIES = {
    component: true,
    symbol: true,
    textStyle: true,
    filter: true
  };

  // 严格导出字段白名单（不包含 id、scope、createdAt、updatedAt、记录内部 schemaVersion、测试/预览临时态）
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
    'captures'
  ];

  var _activeExportLocks = {};
  var _lastExportTimestamps = {};

  function createTransferError(code, message) {
    var err = new Error(message || '正则导出失败');
    err.code = code || 'EXPORT_ERROR';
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
    if (proto !== null && proto !== Object.prototype) {
      throw createTransferError('CORRUPT_RULE_RECORD', '规则配置包含非普通对象，无法安全序列化');
    }

    var out = {};
    var keys = Object.keys(val);
    for (var k = 0; k < keys.length; k++) {
      var key = keys[k];
      if (key === '__proto__' || key === 'constructor' || key === 'prototype') continue;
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

  // 纯函数：将单条规则转换为导出白名单快照，不修改原规则内容，不 trim，不丢弃 "" 或 false，不导出内部身份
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

    // 严格保留原始字符串（反斜杠、Emoji、换行、前导尾随空格、$1、HTML/CSS、空字符串）及布尔 false
    var exportedRule = {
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
      captures: sanitizeCapturesMetadata(rawRule.captures)
    };

    return exportedRule;
  }

  // 纯函数：检查单条规则大小并序列化成规范化导出规则数组
  function serializeRegexRules(scope, rules) {
    var cleanScope = validateScopeStrict(scope);
    if (!Array.isArray(rules)) {
      throw createTransferError('INVALID_RULES_ARRAY', '待导出的规则列表格式无效');
    }
    if (rules.length > LIMITS.MAX_EXPORT_RULES) {
      throw createTransferError(
        'EXPORT_LIMIT_EXCEEDED',
        '单次导出规则数量 (' + rules.length + ') 超出安全上限 (' + LIMITS.MAX_EXPORT_RULES + ' 条)'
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

  // 纯函数：构造统一导出 JSON 对象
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
        '导出文件总大小 (' + Math.ceil(totalBytes / 1024) + ' KB) 超出安全上限 (5120 KB)'
      );
    }

    return {
      payload: payload,
      jsonText: jsonText,
      byteLength: totalBytes,
      ruleCount: cleanRules.length
    };
  }

  // 文件名安全清理（仅处理导出文件名，绝不修改规则本身的 rule.name）
  function sanitizeFilenameSegment(rawName, fallbackName, maxChars) {
    var maxLen = Number(maxChars) > 0 ? Number(maxChars) : 64;
    var s = String(rawName == null ? '' : rawName);
    // 清理控制字符
    s = s.replace(/[\u0000-\u001F\u007F]/g, '');
    // 清理路径分隔符与系统保留字符
    s = s.replace(/[\\/:*?"<>|]/g, '_');
    // 折叠连续空白与下划线，去除首尾点号与空格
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

  // 检查旧规则表达语法是否异常（仅做静态语法检测，绝不执行用户正则）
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

  // 触发 UTF-8 application/json 文件下载，确保节点与 ObjectURL 及时释放
  function downloadRegexExport(payloadOrText, filename) {
    var cleanFilename = sanitizeFilenameSegment(String(filename || '').replace(/\.json$/i, ''), '正则导出', 80) + '.json';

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

    var blob = new Blob([jsonText], { type: 'application/json;charset=utf-8' });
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
      byteLength: getUtf8ByteLength(jsonText)
    };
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

  // 导出单条正则规则（复用 AiWorkspaceRegex.getRegexRule）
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

      // 独立快照：即使后续编辑器或列表异步变更，也不影响此次导出
      var built = buildRegexExportPayload(cleanScope, [rule], options);
      var syntaxWarnings = inspectSyntaxWarnings(built.payload.rules);
      var filename = buildSingleRuleFilename(rule.name);
      var dlRes = downloadRegexExport(built, filename);

      return {
        ok: true,
        scope: cleanScope,
        filename: dlRes.filename,
        ruleCount: 1,
        byteLength: built.byteLength,
        syntaxWarningCount: syntaxWarnings.length,
        syntaxWarningNames: syntaxWarnings
      };
    } finally {
      releaseExportGuard(lockKey);
    }
  }

  // 导出当前业务全部正则规则（复用 AiWorkspaceRegex.listRegexRules）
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

      // 二次校验全部记录确实归属当前明确 scope，防止任何部分损坏或跨作用域混入
      for (var i = 0; i < rules.length; i++) {
        if (!rules[i] || (rules[i].scope && rules[i].scope !== cleanScope)) {
          throw createTransferError('SCOPE_MISMATCH', '检测到规则作用域归属异常，已中止导出');
        }
      }

      var built = buildRegexExportPayload(cleanScope, rules, options);
      var syntaxWarnings = inspectSyntaxWarnings(built.payload.rules);
      var filename = buildAllRulesFilename(cleanScope, new Date());
      var dlRes = downloadRegexExport(built, filename);

      return {
        ok: true,
        scope: cleanScope,
        filename: dlRes.filename,
        ruleCount: built.ruleCount,
        byteLength: built.byteLength,
        syntaxWarningCount: syntaxWarnings.length,
        syntaxWarningNames: syntaxWarnings
      };
    } finally {
      releaseExportGuard(lockKey);
    }
  }

  var api = {
    EXPORT_FORMAT: EXPORT_FORMAT,
    EXPORT_SCHEMA_VERSION: EXPORT_SCHEMA_VERSION,
    EXPORT_RULE_WHITELIST: EXPORT_RULE_WHITELIST.slice(),
    LIMITS: LIMITS,
    validateScopeStrict: validateScopeStrict,
    sanitizeExportRuleRecord: sanitizeExportRuleRecord,
    serializeRegexRules: serializeRegexRules,
    buildRegexExportPayload: buildRegexExportPayload,
    sanitizeFilenameSegment: sanitizeFilenameSegment,
    buildSingleRuleFilename: buildSingleRuleFilename,
    buildAllRulesFilename: buildAllRulesFilename,
    downloadRegexExport: downloadRegexExport,
    exportRegexRule: exportRegexRule,
    exportAllRegexRules: exportAllRegexRules
  };

  global.AiWorkspaceRegexTransfer = api;
})(typeof window !== 'undefined' ? window : globalThis);
