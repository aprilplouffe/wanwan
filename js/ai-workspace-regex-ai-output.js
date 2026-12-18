// ai-workspace-regex-ai-output.js — 正则系统第十一阶段（11.1—11.8）：使用范围绑定、AI 输出指令生成、去重冲突检测、Token 预算与会话级控制
(function(global) {
  'use strict';

  var MODULE_VERSION = '11.8.0';
  var VALID_SCOPES = { zhiyu: true, dream: true };
  var VALID_USAGE_SCOPES = {
    zhiyu: ['global', 'character', 'conversation', 'preset'],
    dream: ['global', 'story', 'conversation', 'preset']
  };
  var VALID_TIMINGS = ['replyStart', 'replyEnd', 'condition', 'greetingOnly', 'custom'];
  var VALID_MESSAGE_TYPES = ['aiReply', 'userMessage', 'greeting'];
  var DISPLAY_TASK_TYPES = {
    chat: true,
    story: true,
    continue: true,
    regenerate: true,
    greeting: true
  };
  var INTERNAL_EXCLUDED_TASK_TYPES = {
    condense: true,
    summary: true,
    memory_extract: true,
    memory: true,
    internal: true
  };

  // 11-F2 正式启用：用户启用规则及 AI 输出联动后自动注入，无需开启隐藏控制台开关（按业务严格隔离）
  var DEFAULT_AI_OUTPUT_TEST_FLAGS = Object.freeze({
    zhiyu: true,
    dream: true
  });
  var _lastDiagnostics = {
    zhiyu: null,
    dream: null
  };
  var _testFlags = {
    zhiyu: DEFAULT_AI_OUTPUT_TEST_FLAGS.zhiyu,
    dream: DEFAULT_AI_OUTPUT_TEST_FLAGS.dream
  };

  // 有界缓存与会话级临时覆盖状态（按 scope 严格隔离）
  var MAX_CACHE_ENTRIES = 32;
  var _effectiveCache = new Map();
  var _sessionOverrides = {
    zhiyu: {}, // sessionId -> { [ruleId]: boolean }
    dream: {}
  };
  var _sessionOverrideRevisions = {
    zhiyu: 1,
    dream: 1
  };
  var _aiRequestGenerations = {
    zhiyu: {},
    dream: {}
  };
  var _greetingInitMarks = {
    zhiyu: {},
    dream: {}
  };

  var LIMITS = Object.freeze({
    MAX_TEMPLATE_LEN: 16384,
    MAX_TIMING_CONDITION_LEN: 1000,
    MAX_REQUIREMENTS_LEN: 4000,
    MAX_CONSTRAINTS_LEN: 4000,
    MAX_CUSTOM_INSTRUCTION_LEN: 8000,
    MAX_INITIAL_STATE_LEN: 8000,
    MAX_OUTPUT_GROUP_LEN: 120,
    MAX_BOUND_IDS: 100,
    MAX_BOUND_ID_LEN: 160,
    DEFAULT_BUDGET_CHARS: 2400
  });

  function normalizeScope(scope) {
    var clean = String(scope || '').trim().toLowerCase();
    return VALID_SCOPES[clean] ? clean : '';
  }

  function isAIOutputInjectionEnabled(scope) {
    var cleanScope = normalizeScope(scope);
    if (!cleanScope) return false;
    var ext = global.__AIW_REGEX_AI_OUTPUT_FLAGS__;
    if (ext && typeof ext === 'object' && typeof ext[cleanScope] === 'boolean') {
      return ext[cleanScope];
    }
    return _testFlags[cleanScope] === true;
  }

  function setAIOutputInjectionEnabled(scope, enabled) {
    var cleanScope = normalizeScope(scope);
    if (!cleanScope) return false;
    var nextVal = enabled === true;
    _testFlags[cleanScope] = nextVal;
    if (global.__AIW_REGEX_AI_OUTPUT_FLAGS__ && typeof global.__AIW_REGEX_AI_OUTPUT_FLAGS__ === 'object') {
      global.__AIW_REGEX_AI_OUTPUT_FLAGS__[cleanScope] = nextVal;
    }
    invalidateScopeCache(cleanScope);
    return nextVal;
  }

  function clampString(val, maxLen) {
    if (val == null) return '';
    var s = String(val);
    return s.length > maxLen ? s.slice(0, maxLen) : s;
  }

  function sanitizeBoundIds(rawIds) {
    if (!Array.isArray(rawIds)) return [];
    var seen = {};
    var out = [];
    for (var i = 0; i < rawIds.length && out.length < LIMITS.MAX_BOUND_IDS; i++) {
      var id = clampString(String(rawIds[i] == null ? '' : rawIds[i]).trim(), LIMITS.MAX_BOUND_ID_LEN);
      if (!id || seen[id]) continue;
      seen[id] = true;
      out.push(id);
    }
    return out;
  }

  function normalizeBinding(rawBinding, scope) {
    var cleanScope = normalizeScope(scope) || 'zhiyu';
    var allowed = VALID_USAGE_SCOPES[cleanScope] || VALID_USAGE_SCOPES.zhiyu;
    var hasExplicitBinding = !!(rawBinding && typeof rawBinding === 'object');
    var src = hasExplicitBinding ? rawBinding : {};

    var usageScope = String(src.usageScope || 'global').trim();
    var validScope = allowed.indexOf(usageScope) >= 0;
    if (!validScope) {
      usageScope = hasExplicitBinding && usageScope ? usageScope : 'global';
    }

    var rawTargets = src.messageTargets && typeof src.messageTargets === 'object' ? src.messageTargets : null;
    var messageTargets = {
      aiReply: rawTargets ? rawTargets.aiReply !== false : true,
      userMessage: rawTargets ? rawTargets.userMessage === true : false,
      greeting: rawTargets ? rawTargets.greeting === true : false
    };

    var boundIds = sanitizeBoundIds(src.boundIds);
    var bindingRevision = Number(src.bindingRevision);
    return {
      usageScope: usageScope,
      boundIds: boundIds,
      messageTargets: messageTargets,
      inheritStoryBindings: src.inheritStoryBindings === true,
      needsRebind: src.needsRebind === true,
      bindingRevision: Number.isFinite(bindingRevision) && bindingRevision > 0 ? Math.floor(bindingRevision) : 1,
      _isLegacy: !hasExplicitBinding,
      _invalidUsageScope: hasExplicitBinding && !validScope
    };
  }

  function normalizeAIOutputConfig(rawCfg) {
    var src = rawCfg && typeof rawCfg === 'object' ? rawCfg : {};
    var timing = String(src.timing || 'replyEnd').trim();
    if (VALID_TIMINGS.indexOf(timing) < 0) {
      timing = 'replyEnd';
    }
    var mode = String(src.instructionMode || 'structured').trim();
    if (mode !== 'structured' && mode !== 'custom') {
      mode = 'structured';
    }
    var rev = Number(src.revision);
    return {
      enabled: src.enabled === true,
      template: clampString(src.template, LIMITS.MAX_TEMPLATE_LEN),
      timing: timing,
      timingCondition: clampString(src.timingCondition, LIMITS.MAX_TIMING_CONDITION_LEN),
      requirements: clampString(src.requirements, LIMITS.MAX_REQUIREMENTS_LEN),
      constraints: clampString(src.constraints, LIMITS.MAX_CONSTRAINTS_LEN),
      customInstruction: clampString(src.customInstruction, LIMITS.MAX_CUSTOM_INSTRUCTION_LEN),
      instructionMode: mode,
      outputGroup: clampString(String(src.outputGroup || '').trim(), LIMITS.MAX_OUTPUT_GROUP_LEN),
      initialStateExample: clampString(src.initialStateExample, LIMITS.MAX_INITIAL_STATE_LEN),
      revision: Number.isFinite(rev) && rev > 0 ? Math.floor(rev) : 1,
      schemaVersion: 1
    };
  }

  // ===== 11.1 会话级临时覆盖（不修改全局规则 enabled） =====
  function getSessionRuleOverrides(scope, sessionId) {
    var cleanScope = normalizeScope(scope);
    var sid = String(sessionId || '').trim();
    if (!cleanScope || !sid) return {};
    var map = _sessionOverrides[cleanScope][sid];
    return map && typeof map === 'object' ? Object.assign({}, map) : {};
  }

  function setSessionRuleOverride(scope, sessionId, ruleId, enabled, options) {
    var cleanScope = normalizeScope(scope);
    var sid = String(sessionId || '').trim();
    var rid = String(ruleId || '').trim();
    if (!cleanScope || !sid || !rid) {
      return { ok: false, reason: 'INVALID_ARGS' };
    }
    var opts = options && typeof options === 'object' ? options : {};
    var rule = opts.rule || null;
    // 11.7 权限约束：userVisible === false 的规则不得通过聊天内控制接口修改
    if (rule && rule.userVisible !== true) {
      return { ok: false, reason: 'NOT_USER_VISIBLE' };
    }
    // 全局停用规则不得通过会话覆盖强制启用
    if (rule && rule.enabled !== true && enabled === true) {
      return { ok: false, reason: 'GLOBALLY_DISABLED' };
    }

    if (!_sessionOverrides[cleanScope][sid]) {
      _sessionOverrides[cleanScope][sid] = {};
    }
    if (enabled === null || enabled === undefined) {
      delete _sessionOverrides[cleanScope][sid][rid];
    } else {
      _sessionOverrides[cleanScope][sid][rid] = enabled === true;
    }
    _sessionOverrideRevisions[cleanScope] += 1;
    invalidateScopeCache(cleanScope);
    return {
      ok: true,
      scope: cleanScope,
      sessionId: sid,
      ruleId: rid,
      sessionEnabled: enabled === null || enabled === undefined ? null : (enabled === true),
      revision: _sessionOverrideRevisions[cleanScope]
    };
  }

  function clearSessionRuleOverrides(scope, sessionId) {
    var cleanScope = normalizeScope(scope);
    var sid = String(sessionId || '').trim();
    if (!cleanScope) return;
    if (sid) {
      delete _sessionOverrides[cleanScope][sid];
    } else {
      _sessionOverrides[cleanScope] = {};
    }
    _sessionOverrideRevisions[cleanScope] += 1;
    invalidateScopeCache(cleanScope);
  }

  function listControllableRules(options) {
    var opts = options && typeof options === 'object' ? options : {};
    var cleanScope = normalizeScope(opts.scope);
    var rules = Array.isArray(opts.rules) ? opts.rules : [];
    var sid = String(opts.conversationId || opts.storyId || '').trim();
    var overrides = opts.sessionOverrides || getSessionRuleOverrides(cleanScope, sid);
    var resolved = resolveEffectiveRegexRules(Object.assign({}, opts, {
      sessionOverrides: {} // 列出所有本应生效但允许用户控制的规则
    }));
    var out = [];
    for (var i = 0; i < resolved.effectiveRules.length; i++) {
      var r = resolved.effectiveRules[i];
      if (!r || r.userVisible !== true) continue;
      out.push({
        id: r.id,
        name: r.name,
        category: r.category,
        mode: r.mode,
        globalEnabled: r.enabled === true,
        sessionEnabled: overrides[r.id] === false ? false : true,
        aiOutputEnabled: !!(r.aiOutput && r.aiOutput.enabled === true)
      });
    }
    return out;
  }

  // ===== 11.1 有效规则筛选 & 11.8 有界缓存 =====
  function buildCacheKey(params) {
    return [
      params.scope,
      params.conversationId || '',
      params.characterId || '',
      params.storyId || '',
      params.branchId || '',
      params.presetId || '',
      params.messageType || 'aiReply',
      params.ruleEpoch || 1,
      params.sessionOverrideRevision || 1,
      params.inheritStoryBindings ? '1' : '0',
      params.rulesFingerprint || ''
    ].join('::');
  }

  function hashQuickText(str) {
    var s = String(str || '');
    var h = 5381;
    for (var i = 0; i < s.length; i++) {
      h = ((h << 5) + h + s.charCodeAt(i)) | 0;
    }
    return (h >>> 0).toString(36);
  }

  function computeRulesFingerprint(rules) {
    if (!Array.isArray(rules) || rules.length === 0) return 'empty';
    var parts = [];
    for (var i = 0; i < rules.length; i++) {
      var r = rules[i];
      if (!r) continue;
      var ao = r.aiOutput && typeof r.aiOutput === 'object' ? r.aiOutput : null;
      var bRev = r.binding && r.binding.bindingRevision ? r.binding.bindingRevision : 1;
      var aoRev = ao && ao.revision ? ao.revision : 1;
      var aoContentSig = ao
        ? [
            ao.instructionMode || 'structured',
            ao.timing || 'replyEnd',
            ao.outputGroup || '',
            hashQuickText(ao.timingCondition),
            hashQuickText(ao.template),
            hashQuickText(ao.requirements),
            hashQuickText(ao.constraints),
            hashQuickText(ao.customInstruction)
          ].join(',')
        : 'none';
      parts.push(
        String(r.id || i) + ':' +
        (r.enabled ? '1' : '0') + ':' +
        String(r.order || 0) + ':' +
        bRev + ':' +
        aoRev + ':' +
        (ao && ao.enabled ? '1' : '0') + ':' +
        aoContentSig
      );
    }
    return parts.join('|');
  }

  function setCacheEntry(key, value) {
    if (_effectiveCache.has(key)) {
      _effectiveCache.delete(key);
    }
    _effectiveCache.set(key, value);
    while (_effectiveCache.size > MAX_CACHE_ENTRIES) {
      var firstKey = _effectiveCache.keys().next().value;
      _effectiveCache.delete(firstKey);
    }
  }

  function invalidateScopeCache(scope) {
    var cleanScope = normalizeScope(scope);
    if (!cleanScope) {
      _effectiveCache.clear();
      return;
    }
    var prefix = cleanScope + '::';
    var keys = Array.from(_effectiveCache.keys());
    for (var i = 0; i < keys.length; i++) {
      if (keys[i].indexOf(prefix) === 0) {
        _effectiveCache.delete(keys[i]);
      }
    }
  }

  function disposeContext(scope, conversationId) {
    var cleanScope = normalizeScope(scope);
    var cid = String(conversationId || '').trim();
    if (!cleanScope) return;
    invalidateScopeCache(cleanScope);
    if (cid) {
      delete _greetingInitMarks[cleanScope][cid];
      delete _aiRequestGenerations[cleanScope][cid];
    }
  }

  function isBindingMatched(binding, ctx, validBindingIds) {
    if (!binding) return { matched: true, invalid: false };
    if (binding._invalidUsageScope) {
      return { matched: false, invalid: true, reason: 'INVALID_USAGE_SCOPE' };
    }
    if (binding.needsRebind) {
      return { matched: false, invalid: true, reason: 'NEEDS_REBIND' };
    }
    if (binding.usageScope === 'global') {
      return { matched: true, invalid: false };
    }
    if (!Array.isArray(binding.boundIds) || binding.boundIds.length === 0) {
      // 失效或空绑定不得自动退化为全局规则
      return { matched: false, invalid: true, reason: 'EMPTY_BOUND_IDS' };
    }
    if (validBindingIds && validBindingIds[binding.usageScope] instanceof Set) {
      var validSet = validBindingIds[binding.usageScope];
      var hasAnyValid = binding.boundIds.some(function(id) { return validSet.has(id); });
      if (!hasAnyValid) {
        return { matched: false, invalid: true, reason: 'STALE_BINDING' };
      }
    }

    if (binding.usageScope === 'character') {
      var charId = String(ctx.characterId || '').trim();
      return { matched: !!charId && binding.boundIds.indexOf(charId) >= 0, invalid: false };
    }
    if (binding.usageScope === 'conversation') {
      var convId = String(ctx.conversationId || '').trim();
      return { matched: !!convId && binding.boundIds.indexOf(convId) >= 0, invalid: false };
    }
    if (binding.usageScope === 'story') {
      var storyId = String(ctx.storyId || '').trim();
      var isBranch = !!String(ctx.branchId || '').trim();
      if (isBranch && ctx.inheritStoryBindings !== true && binding.inheritStoryBindings !== true) {
        return { matched: false, invalid: false, reason: 'BRANCH_NOT_INHERITED' };
      }
      return { matched: !!storyId && binding.boundIds.indexOf(storyId) >= 0, invalid: false };
    }
    if (binding.usageScope === 'preset') {
      var presetId = String(ctx.presetId || '').trim();
      return { matched: !!presetId && binding.boundIds.indexOf(presetId) >= 0, invalid: false };
    }
    return { matched: false, invalid: true, reason: 'UNKNOWN_USAGE_SCOPE' };
  }

  function resolveEffectiveRegexRules(options) {
    var opts = options && typeof options === 'object' ? options : {};
    var cleanScope = normalizeScope(opts.scope);
    if (!cleanScope) {
      return {
        effectiveRules: [],
        skippedInvalidBindings: [],
        skippedDisabledBySession: [],
        cacheHit: false,
        cacheKey: ''
      };
    }

    var rules = Array.isArray(opts.rules) ? opts.rules : [];
    var messageType = VALID_MESSAGE_TYPES.indexOf(opts.messageType) >= 0 ? opts.messageType : 'aiReply';
    var sid = String(opts.conversationId || opts.storyId || '').trim();
    var sessionOverrides = opts.sessionOverrides && typeof opts.sessionOverrides === 'object'
      ? opts.sessionOverrides
      : getSessionRuleOverrides(cleanScope, sid);
    var disabledIdsSet = {};
    if (Array.isArray(opts.disabledRuleIds)) {
      for (var di = 0; di < opts.disabledRuleIds.length; di++) {
        disabledIdsSet[String(opts.disabledRuleIds[di] || '').trim()] = true;
      }
    }
    var hasCustomValidSet = !!(opts.validBindingIds && typeof opts.validBindingIds === 'object');
    var canUseCache = !hasCustomValidSet && !Array.isArray(opts.disabledRuleIds) && !opts.skipCache;
    var cacheKey = buildCacheKey({
      scope: cleanScope,
      conversationId: opts.conversationId,
      characterId: opts.characterId,
      storyId: opts.storyId,
      branchId: opts.branchId,
      presetId: opts.presetId,
      messageType: messageType,
      ruleEpoch: opts.ruleEpoch || 1,
      sessionOverrideRevision: _sessionOverrideRevisions[cleanScope],
      inheritStoryBindings: opts.inheritStoryBindings === true,
      rulesFingerprint: computeRulesFingerprint(rules)
    });

    if (canUseCache && _effectiveCache.has(cacheKey)) {
      var cached = _effectiveCache.get(cacheKey);
      return Object.assign({}, cached, { cacheHit: true });
    }

    var effectiveRules = [];
    var skippedInvalidBindings = [];
    var skippedDisabledBySession = [];

    for (var i = 0; i < rules.length; i++) {
      var raw = rules[i];
      if (!raw || typeof raw !== 'object') continue;
      if (normalizeScope(raw.scope) !== cleanScope) continue;
      if (raw.enabled !== true) continue;
      var pat = String(raw.pattern == null ? '' : raw.pattern).trim();
      if (!pat) continue;

      var rid = String(raw.id || '').trim();
      if (rid && (sessionOverrides[rid] === false || disabledIdsSet[rid])) {
        skippedDisabledBySession.push(rid);
        continue;
      }

      var binding = normalizeBinding(raw.binding, cleanScope);
      if (binding.messageTargets[messageType] !== true) {
        continue;
      }

      var matchRes = isBindingMatched(binding, opts, opts.validBindingIds);
      if (matchRes.invalid) {
        skippedInvalidBindings.push({
          ruleId: rid,
          name: String(raw.name || ''),
          reason: matchRes.reason || 'INVALID_BINDING'
        });
        continue;
      }
      if (!matchRes.matched) continue;

      effectiveRules.push(Object.assign({}, raw, {
        binding: binding,
        aiOutput: normalizeAIOutputConfig(raw.aiOutput)
      }));
    }

    effectiveRules.sort(function(a, b) {
      var ordDiff = (Number(a.order) || 0) - (Number(b.order) || 0);
      if (ordDiff !== 0) return ordDiff;
      return String(a.id || '').localeCompare(String(b.id || ''));
    });

    var result = {
      effectiveRules: effectiveRules,
      skippedInvalidBindings: skippedInvalidBindings,
      skippedDisabledBySession: skippedDisabledBySession,
      cacheHit: false,
      cacheKey: cacheKey
    };
    if (canUseCache) {
      setCacheEntry(cacheKey, result);
    }
    return result;
  }

  // ===== 11.2 / 11.3 XML 标签提取、一致性检查、本地指令生成 & Token 估算 =====
  function extractXmlTags(text) {
    var src = String(text || '');
    var tags = [];
    var seen = {};
    var re = /<([A-Za-z_][A-Za-z0-9_:-]*)\b[^>]*>/g;
    var m;
    while ((m = re.exec(src)) !== null) {
      var name = m[1];
      if (!seen[name]) {
        seen[name] = true;
        tags.push(name);
      }
    }
    return tags;
  }

  function extractXmlTagSignature(text) {
    var src = String(text || '');
    var re = /<([A-Za-z_][A-Za-z0-9_:-]*)\b[^>]*>/g;
    var out = [];
    var m;
    while ((m = re.exec(src)) !== null) {
      out.push(m[1]);
    }
    return out;
  }

  function extractStaticMarkers(text) {
    var src = String(text || '');
    var markers = [];
    var re = /\[([^\[\]\r\n]{1,40})\]/g;
    var m;
    while ((m = re.exec(src)) !== null) {
      markers.push('[' + m[1] + ']');
    }
    return markers;
  }

  function checkTemplateConsistency(rule, aiOutput) {
    var warnings = [];
    var r = rule && typeof rule === 'object' ? rule : {};
    var ao = normalizeAIOutputConfig(aiOutput || r.aiOutput);
    var pattern = String(r.pattern || '');
    var template = String(ao.template || '').trim();

    if (!template) {
      if (ao.enabled) {
        warnings.push('已启用 AI 输出联动，但未填写输出结构示例。');
      }
      return { consistent: warnings.length === 0, warnings: warnings };
    }

    var patternTags = extractXmlTags(pattern);
    var templateTags = extractXmlTags(template);
    if (patternTags.length > 0 && templateTags.length > 0) {
      for (var i = 0; i < patternTags.length; i++) {
        if (templateTags.indexOf(patternTags[i]) < 0) {
          warnings.push('输出结构缺少匹配表达式中的标签：<' + patternTags[i] + '>');
        }
      }
      var pSig = extractXmlTagSignature(pattern);
      var tSig = extractXmlTagSignature(template);
      var sharedP = pSig.filter(function(t) { return tSig.indexOf(t) >= 0; });
      var sharedT = tSig.filter(function(t) { return pSig.indexOf(t) >= 0; });
      if (sharedP.length >= 2 && sharedP.join(',') !== sharedT.slice(0, sharedP.length).join(',')) {
        warnings.push('输出结构中的标签顺序与匹配表达式不一致。');
      }
    }

    var patternMarkers = extractStaticMarkers(pattern.replace(/\\\[/g, '[').replace(/\\\]/g, ']'));
    if (patternMarkers.length > 0 && templateTags.length === 0) {
      for (var mi = 0; mi < patternMarkers.length; mi++) {
        if (template.indexOf(patternMarkers[mi]) < 0 && patternMarkers[mi].length <= 24) {
          // 跳过明显是正则字符类的情况
          if (/^\[(\^|a-zA-Z0-9-]*-|[\\])/.test(patternMarkers[mi])) continue;
          warnings.push('输出结构中未包含匹配表达式里的静态标记：' + patternMarkers[mi]);
        }
      }
    }

    var captures = Array.isArray(r.captures) ? r.captures : [];
    if (captures.length > 0 && templateTags.length > 0) {
      for (var ci = 0; ci < captures.length; ci++) {
        var cap = captures[ci];
        if (!cap || !cap.fieldName) continue;
        var fn = String(cap.fieldName).trim();
        if (fn && template.indexOf('<' + fn) < 0 && template.toLowerCase().indexOf(fn.toLowerCase()) < 0) {
          warnings.push('输出结构可能缺少捕获字段：' + fn);
        }
      }
    }

    return {
      consistent: warnings.length === 0,
      warnings: warnings
    };
  }

  function formatTimingLabel(timing, timingCondition) {
    if (timing === 'replyStart') return '每次 AI 回复开始时';
    if (timing === 'replyEnd') return '每次 AI 回复结束时';
    if (timing === 'greetingOnly') return '仅在开场白中';
    if (timing === 'condition') {
      return timingCondition ? ('符合以下条件时：' + timingCondition) : '符合指定剧情条件时';
    }
    if (timing === 'custom') {
      return timingCondition || '按说明时机输出';
    }
    return '每次 AI 回复结束时';
  }

  function estimateTokens(text) {
    var s = String(text || '');
    if (!s) return { chars: 0, estimatedTokens: 0, isEstimate: true };
    var cjk = (s.match(/[\u4e00-\u9fff\u3000-\u303f\uff00-\uffef]/g) || []).length;
    var other = s.length - cjk;
    var est = Math.ceil(cjk * 1.1 + other / 4);
    return {
      chars: s.length,
      estimatedTokens: est,
      isEstimate: true
    };
  }

  function buildLocalInstruction(rule, aiOutput) {
    var r = rule && typeof rule === 'object' ? rule : {};
    var ao = normalizeAIOutputConfig(aiOutput || r.aiOutput);
    if (ao.instructionMode === 'custom' && ao.customInstruction.trim()) {
      return ao.customInstruction.trim();
    }
    var lines = [];
    var title = String(r.name || '未命名组件').trim();
    lines.push('【输出结构：' + title + '】');
    lines.push('输出时机：' + formatTimingLabel(ao.timing, ao.timingCondition));
    if (ao.template.trim()) {
      lines.push('目标格式示例：\n' + ao.template.trim());
    }
    if (ao.initialStateExample.trim()) {
      lines.push('初始状态参考：\n' + ao.initialStateExample.trim());
    }
    if (ao.requirements.trim()) {
      lines.push('内容要求：' + ao.requirements.trim());
    }
    if (ao.constraints.trim()) {
      lines.push('强制约束：' + ao.constraints.trim());
    } else {
      lines.push('强制约束：严格保持标签名称与字段顺序，不遗漏必需字段，不在组件内部添加额外解释，不使用 Markdown 代码围栏包裹，不输出完整 HTML/CSS/JavaScript。');
    }
    return lines.join('\n');
  }

  // ===== 11.3 AI 一键生成输出指令（数据最小化 + 不可信返回校验 + 取消与迟到拦截） =====
  function buildAIHelperRequestPayload(rule, aiOutput) {
    var r = rule && typeof rule === 'object' ? rule : {};
    var ao = normalizeAIOutputConfig(aiOutput || r.aiOutput);
    var captures = Array.isArray(r.captures)
      ? r.captures.map(function(c) {
          return {
            index: Number(c.index),
            fieldName: c.fieldName || null,
            label: c.label || ''
          };
        })
      : [];
    // 严格最小化：绝不发送完整聊天记录、任何记忆数据、HTML/CSS replacement 或无关角色资料
    return {
      ruleName: clampString(String(r.name || '').trim(), 160),
      mode: r.mode === 'tool' ? 'tool' : 'general',
      category: r.category || null,
      target: clampString(String(r.target || ''), 2000),
      pattern: clampString(String(r.pattern || ''), 2000),
      captures: captures,
      template: ao.template,
      timing: ao.timing,
      timingCondition: ao.timingCondition,
      requirements: ao.requirements,
      constraints: ao.constraints
    };
  }

  function parseAIHelperResponse(rawText) {
    var text = String(rawText || '').trim();
    if (!text) return { ok: false, error: 'AI 返回内容为空' };
    var jsonStr = text;
    var fence = text.match(/```(?:json)?\s*([\s\S]*?)```/i);
    if (fence && fence[1]) {
      jsonStr = fence[1].trim();
    }
    var parsed;
    try {
      parsed = JSON.parse(jsonStr);
    } catch (_) {
      return { ok: false, error: 'AI 返回格式不是合法 JSON 结构' };
    }
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return { ok: false, error: 'AI 返回结果不是有效对象' };
    }
    return {
      ok: true,
      draft: {
        timing: typeof parsed.timing === 'string' ? clampString(parsed.timing.trim(), 200) : '',
        requirements: typeof parsed.requirements === 'string' ? clampString(parsed.requirements.trim(), LIMITS.MAX_REQUIREMENTS_LEN) : '',
        constraints: typeof parsed.constraints === 'string' ? clampString(parsed.constraints.trim(), LIMITS.MAX_CONSTRAINTS_LEN) : ''
      }
    };
  }

  async function generateInstructionWithAI(options) {
    var opts = options && typeof options === 'object' ? options : {};
    var cleanScope = normalizeScope(opts.scope) || 'zhiyu';
    var ruleKey = String((opts.rule && opts.rule.id) || opts.requestKey || 'draft').trim();
    var requestFn = typeof opts.requestFn === 'function' ? opts.requestFn : null;
    if (!requestFn) {
      return { ok: false, code: 'AI_CONFIG_MISSING', error: '未配置可用的 AI 请求函数' };
    }
    if (opts.signal && opts.signal.aborted) {
      return { ok: false, code: 'ABORTED', error: '已取消生成' };
    }

    var nextGen = (Number(_aiRequestGenerations[cleanScope][ruleKey]) || 0) + 1;
    _aiRequestGenerations[cleanScope][ruleKey] = nextGen;

    var payload = buildAIHelperRequestPayload(opts.rule, opts.aiOutput);
    var systemMsg = '你是正则输出指令助手。请仅根据提供的规则信息生成简洁的 JSON 草稿，包含 timing、requirements、constraints 三个字符串字段。不得输出代码、HTML、CSS 或解释文字。';
    var messages = [
      { role: 'system', content: systemMsg },
      { role: 'user', content: JSON.stringify(payload) }
    ];

    var rawResp;
    try {
      rawResp = await requestFn({
        scope: cleanScope,
        messages: messages,
        signal: opts.signal,
        payload: payload
      });
    } catch (err) {
      if (err && (err.name === 'AbortError' || err.code === 'ABORTED')) {
        return { ok: false, code: 'ABORTED', error: '已取消生成' };
      }
      return { ok: false, code: 'REQUEST_FAILED', error: (err && err.message) || 'AI 请求失败' };
    }

    // 迟到结果拦截
    if (_aiRequestGenerations[cleanScope][ruleKey] !== nextGen) {
      return { ok: false, code: 'STALE_RESULT', error: '已忽略过期的生成结果' };
    }
    if (opts.signal && opts.signal.aborted) {
      return { ok: false, code: 'ABORTED', error: '已取消生成' };
    }

    var parsed = parseAIHelperResponse(rawResp);
    if (!parsed.ok) {
      return { ok: false, code: 'INVALID_RESPONSE', error: parsed.error };
    }

    var consistency = checkTemplateConsistency(opts.rule, opts.aiOutput);
    var previewAo = normalizeAIOutputConfig(Object.assign({}, opts.aiOutput, {
      requirements: parsed.draft.requirements || (opts.aiOutput && opts.aiOutput.requirements) || '',
      constraints: parsed.draft.constraints || (opts.aiOutput && opts.aiOutput.constraints) || ''
    }));
    var previewText = buildLocalInstruction(opts.rule, previewAo);
    return {
      ok: true,
      draft: parsed.draft,
      previewText: previewText,
      consistency: consistency,
      tokens: estimateTokens(previewText),
      requiresUserConfirm: true
    };
  }

  function cancelInstructionGeneration(scope, ruleId) {
    var cleanScope = normalizeScope(scope) || 'zhiyu';
    var ruleKey = String(ruleId || 'draft').trim();
    _aiRequestGenerations[cleanScope][ruleKey] = (Number(_aiRequestGenerations[cleanScope][ruleKey]) || 0) + 1;
  }

  // ===== 11.4 开场白重复初始化保护 & 安全预览 =====
  function checkAndMarkGreetingInit(scope, conversationId, greetingId) {
    var cleanScope = normalizeScope(scope);
    var cid = String(conversationId || '').trim();
    var gid = String(greetingId || 'default').trim();
    if (!cleanScope || !cid) return { shouldInit: false, reason: 'INVALID_CONTEXT' };
    var prev = _greetingInitMarks[cleanScope][cid];
    if (prev === gid) {
      return { shouldInit: false, reason: 'ALREADY_INITIALIZED', greetingId: gid };
    }
    _greetingInitMarks[cleanScope][cid] = gid;
    return { shouldInit: true, greetingId: gid };
  }

  function processGreetingPreview(options) {
    var opts = options && typeof options === 'object' ? options : {};
    var originalText = String(opts.greetingText || '');
    var resolved = resolveEffectiveRegexRules(Object.assign({}, opts, {
      messageType: 'greeting'
    }));
    var previewText = originalText;
    var appliedRuleIds = [];
    var renderer = global.AiWorkspaceRegexRenderer;
    if (typeof opts.transformFn === 'function') {
      previewText = String(opts.transformFn(originalText, resolved.effectiveRules) || originalText);
      appliedRuleIds = resolved.effectiveRules.map(function(r) { return r.id; });
    } else if (renderer && typeof renderer.sanitizeRenderedHtml === 'function') {
      // 安全降级：仅返回净化后的预览文本，不执行任何用户脚本
      previewText = renderer.sanitizeRenderedHtml(originalText);
    }
    return {
      originalText: originalText,
      previewText: previewText,
      appliedRuleIds: appliedRuleIds,
      effectiveRuleCount: resolved.effectiveRules.length
    };
  }

  // ===== 11.5 / 11.6 / 11.8 指令去重、冲突检测、预算与正式注入块构建 =====
  function detectInstructionConflicts(entries) {
    var conflicts = [];
    var byTag = {};
    var byGroupTiming = {};

    for (var i = 0; i < entries.length; i++) {
      var e = entries[i];
      var ao = e.aiOutput;
      var tags = extractXmlTags(ao.template);
      var sig = extractXmlTagSignature(ao.template).join('>');

      for (var ti = 0; ti < tags.length; ti++) {
        var tag = tags[ti];
        if (!byTag[tag]) {
          byTag[tag] = { ruleName: e.rule.name, sig: sig, timing: ao.timing, template: ao.template.trim() };
        } else {
          var prev = byTag[tag];
          if (prev.sig && sig && prev.sig !== sig) {
            conflicts.push('标签 <' + tag + '> 在规则「' + prev.ruleName + '」与「' + e.rule.name + '」中字段结构或顺序不一致。');
          }
          if ((prev.timing === 'replyStart' && ao.timing === 'replyEnd') || (prev.timing === 'replyEnd' && ao.timing === 'replyStart')) {
            conflicts.push('标签 <' + tag + '> 同时要求在回复开头与回复结尾输出（规则「' + prev.ruleName + '」与「' + e.rule.name + '」）。');
          }
        }
      }

      if (ao.outputGroup) {
        if (!byGroupTiming[ao.outputGroup]) {
          byGroupTiming[ao.outputGroup] = { timing: ao.timing, ruleName: e.rule.name };
        } else if (byGroupTiming[ao.outputGroup].timing !== ao.timing) {
          conflicts.push('输出组「' + ao.outputGroup + '」存在冲突的输出时机。');
        }
      }
    }
    return conflicts;
  }

  function buildAIOutputPromptSection(options) {
    var opts = options && typeof options === 'object' ? options : {};
    var cleanScope = normalizeScope(opts.scope);
    var taskType = String(opts.taskType || (cleanScope === 'dream' ? 'story' : 'chat')).trim();
    var budgetChars = Number.isFinite(Number(opts.budgetChars)) && Number(opts.budgetChars) > 0
      ? Math.floor(Number(opts.budgetChars))
      : LIMITS.DEFAULT_BUDGET_CHARS;

    var emptyStats = {
      ruleCount: 0,
      ruleIds: [],
      totalChars: 0,
      estimatedTokens: 0,
      isEstimate: true,
      overBudget: false,
      skippedByFlag: false,
      skippedByTask: false,
      dedupedGroups: [],
      conflicts: []
    };

    if (!cleanScope) {
      return { block: '', diagnostics: ['无效的业务作用域'], stats: emptyStats };
    }
    // 11.8 测试开关关闭时绝不改变现有 AI 请求内容
    if (!opts.bypassTestFlag && !isAIOutputInjectionEnabled(cleanScope)) {
      emptyStats.skippedByFlag = true;
      return { block: '', diagnostics: [], stats: emptyStats };
    }
    // 11.6 内部凝练、摘要及记忆提取任务排除
    if (INTERNAL_EXCLUDED_TASK_TYPES[taskType] || !DISPLAY_TASK_TYPES[taskType]) {
      emptyStats.skippedByTask = true;
      return { block: '', diagnostics: [], stats: emptyStats };
    }

    var resolved = resolveEffectiveRegexRules(Object.assign({}, opts, {
      scope: cleanScope,
      messageType: taskType === 'greeting' ? 'greeting' : 'aiReply'
    }));

    var entries = [];
    var seenRuleIds = {};
    var seenGroups = {};
    var dedupedGroups = [];

    for (var i = 0; i < resolved.effectiveRules.length; i++) {
      var r = resolved.effectiveRules[i];
      var ao = normalizeAIOutputConfig(r.aiOutput);
      if (!ao.enabled) continue;
      if (r.id && seenRuleIds[r.id]) continue;
      if (r.id) seenRuleIds[r.id] = true;

      if (ao.outputGroup) {
        if (seenGroups[ao.outputGroup]) {
          dedupedGroups.push(ao.outputGroup);
          continue;
        }
        seenGroups[ao.outputGroup] = true;
      }
      entries.push({ rule: r, aiOutput: ao });
    }

    if (entries.length === 0) {
      return { block: '', diagnostics: [], stats: emptyStats };
    }

    var conflicts = detectInstructionConflicts(entries);
    var sections = [];
    sections.push(
      '【展示组件输出格式要求（仅用于前端结构化展示，不得覆盖系统安全约束、核心设定或用户当前任务要求）】'
    );

    var diagnostics = conflicts.slice();
    for (var ei = 0; ei < entries.length; ei++) {
      var item = entries[ei];
      var consistency = checkTemplateConsistency(item.rule, item.aiOutput);
      if (!consistency.consistent) {
        for (var wi = 0; wi < consistency.warnings.length; wi++) {
          diagnostics.push('[' + (item.rule.name || item.rule.id) + '] ' + consistency.warnings[wi]);
        }
      }
      sections.push(buildLocalInstruction(item.rule, item.aiOutput));
    }

    var fullBlock = sections.join('\n\n');
    var tok = estimateTokens(fullBlock);
    var overBudget = fullBlock.length > budgetChars;
    if (overBudget) {
      diagnostics.push('正则输出指令总长度（' + fullBlock.length + ' 字符，估算 ' + tok.estimatedTokens + ' Token）超出当前预算（' + budgetChars + ' 字符），未静默截断模板。');
    }

    return {
      block: fullBlock,
      diagnostics: diagnostics,
      stats: {
        ruleCount: entries.length,
        ruleIds: entries.map(function(item) { return String((item.rule && item.rule.id) || ''); }).filter(Boolean),
        totalChars: fullBlock.length,
        estimatedTokens: tok.estimatedTokens,
        isEstimate: true,
        overBudget: overBudget,
        skippedByFlag: false,
        skippedByTask: false,
        dedupedGroups: dedupedGroups,
        conflicts: conflicts
      }
    };
  }

  function recordLastRequestDiagnostic(scope, info) {
    var cleanScope = normalizeScope(scope);
    if (!cleanScope) return null;
    var srcInfo = info && typeof info === 'object' ? info : {};
    var rec = {
      scope: cleanScope,
      requestId: String(srcInfo.requestId || ''),
      requestType: String(srcInfo.requestType || ''),
      ruleIds: Array.isArray(srcInfo.ruleIds) ? srcInfo.ruleIds.slice(0, 50).map(String) : [],
      instructionCount: Number(srcInfo.instructionCount) || 0,
      totalChars: Number(srcInfo.totalChars) || 0,
      injected: srcInfo.injected === true,
      skippedByFlag: srcInfo.skippedByFlag === true,
      skippedByTask: srcInfo.skippedByTask === true,
      apiProtocol: String(srcInfo.apiProtocol || 'openai-compatible'),
      reason: String(srcInfo.reason || ''),
      diagnostics: Array.isArray(srcInfo.diagnostics) ? srcInfo.diagnostics.slice(0, 10).map(String) : [],
      recordedAt: new Date().toISOString()
    };
    _lastDiagnostics[cleanScope] = rec;
    return rec;
  }

  function getLastRequestDiagnostic(scope) {
    var cleanScope = normalizeScope(scope);
    if (!cleanScope) return null;
    return _lastDiagnostics[cleanScope] || null;
  }

  function collectEffectiveRegexOutputInstructions(options) {
    return buildAIOutputPromptSection(options);
  }

  function getDiagnosticsSnapshot() {
    return {
      version: MODULE_VERSION,
      testFlags: {
        zhiyu: _testFlags.zhiyu,
        dream: _testFlags.dream
      },
      cacheEntries: _effectiveCache.size,
      maxCacheEntries: MAX_CACHE_ENTRIES,
      sessionOverrideRevisions: Object.assign({}, _sessionOverrideRevisions),
      lastDiagnostics: {
        zhiyu: _lastDiagnostics.zhiyu,
        dream: _lastDiagnostics.dream
      }
    };
  }

  var api = {
    MODULE_VERSION: MODULE_VERSION,
    DEFAULT_AI_OUTPUT_TEST_FLAGS: DEFAULT_AI_OUTPUT_TEST_FLAGS,
    VALID_USAGE_SCOPES: VALID_USAGE_SCOPES,
    VALID_TIMINGS: VALID_TIMINGS,
    VALID_MESSAGE_TYPES: VALID_MESSAGE_TYPES,
    LIMITS: LIMITS,
    isAIOutputInjectionEnabled: isAIOutputInjectionEnabled,
    setAIOutputInjectionEnabled: setAIOutputInjectionEnabled,
    normalizeBinding: normalizeBinding,
    normalizeAIOutputConfig: normalizeAIOutputConfig,
    resolveEffectiveRegexRules: resolveEffectiveRegexRules,
    getSessionRuleOverrides: getSessionRuleOverrides,
    setSessionRuleOverride: setSessionRuleOverride,
    clearSessionRuleOverrides: clearSessionRuleOverrides,
    listControllableRules: listControllableRules,
    checkTemplateConsistency: checkTemplateConsistency,
    estimateTokens: estimateTokens,
    buildLocalInstruction: buildLocalInstruction,
    buildAIHelperRequestPayload: buildAIHelperRequestPayload,
    parseAIHelperResponse: parseAIHelperResponse,
    generateInstructionWithAI: generateInstructionWithAI,
    cancelInstructionGeneration: cancelInstructionGeneration,
    checkAndMarkGreetingInit: checkAndMarkGreetingInit,
    processGreetingPreview: processGreetingPreview,
    detectInstructionConflicts: detectInstructionConflicts,
    buildAIOutputPromptSection: buildAIOutputPromptSection,
    collectEffectiveRegexOutputInstructions: collectEffectiveRegexOutputInstructions,
    recordLastRequestDiagnostic: recordLastRequestDiagnostic,
    getLastRequestDiagnostic: getLastRequestDiagnostic,
    invalidateScopeCache: invalidateScopeCache,
    disposeContext: disposeContext,
    getDiagnosticsSnapshot: getDiagnosticsSnapshot
  };

  global.AiWorkspaceRegexAIOutput = api;
})(typeof window !== 'undefined' ? window : globalThis);
