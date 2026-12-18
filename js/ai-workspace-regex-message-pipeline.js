// ai-workspace-regex-message-pipeline.js — 知屿/织梦原始消息与展示消息分离、公共展示数据管线与生命周期保护模块（第 10.2 阶段）
(function(global) {
  'use strict';

  var PIPELINE_SCHEMA_VERSION = 1;
  var DEFAULT_CONTEXT_ID = 'default_presentation_ctx';

  var NON_TEXT_MESSAGE_TYPES = Object.freeze({
    image: true,
    img: true,
    audio: true,
    voice: true,
    video: true,
    file: true,
    attachment: true,
    binary: true,
    blob: true,
    sticker: true,
    location: true
  });

  var requestSeq = 0;
  var contextTokenSeq = 0;

  var localScopeRuleEpochs = {
    zhiyu: 1,
    dream: 1
  };

  var contextRecords = Object.create(null);
  var tasksByRequestId = Object.create(null);
  var activeTaskByCompositeKey = Object.create(null);
  var latestRevisionByCompositeKey = Object.create(null);
  var keyGenerationByCompositeKey = Object.create(null);
  var ephemeralPresentationsByKey = Object.create(null);
  var keyOrderFifo = [];
  var MAX_EPHEMERAL_SLOTS = 200;

  var ruleListenerUnsubscribe = null;

  function normalizeStrictScope(scope) {
    if (typeof scope !== 'string') return '';
    var clean = scope.trim();
    return (clean === 'zhiyu' || clean === 'dream') ? clean : '';
  }

  function nextRequestId(scope) {
    requestSeq += 1;
    var engine = getEngine();
    if (engine && typeof engine.createRequestId === 'function') {
      return 'mp_' + (scope || 'invalid') + '_' + engine.createRequestId() + '_' + requestSeq;
    }
    return 'mp_' + (scope || 'invalid') + '_' + Date.now() + '_' + requestSeq;
  }

  function getEngine() {
    if (global.AiWorkspaceRegexEngine && typeof global.AiWorkspaceRegexEngine.executeRegexPipeline === 'function') {
      return global.AiWorkspaceRegexEngine;
    }
    return null;
  }

  function getRegexService() {
    if (global.AiWorkspaceRegex && typeof global.AiWorkspaceRegex.listRegexRules === 'function') {
      return global.AiWorkspaceRegex;
    }
    if (global.AiWorkspaceStorage && typeof global.AiWorkspaceStorage.listRegexRules === 'function') {
      return global.AiWorkspaceStorage;
    }
    return null;
  }

  function getEffectiveScopeRuleEpoch(scope) {
    var cleanScope = normalizeStrictScope(scope);
    if (!cleanScope) return 0;
    var storageEpoch = 0;
    var svc = getRegexService();
    if (svc && typeof svc.getRegexRuleEpoch === 'function') {
      try {
        storageEpoch = Number(svc.getRegexRuleEpoch(cleanScope)) || 0;
      } catch (_) {}
    }
    var localEpoch = Number(localScopeRuleEpochs[cleanScope]) || 1;
    return Math.max(storageEpoch, localEpoch);
  }

  function ensureRuleChangeSubscription() {
    if (ruleListenerUnsubscribe) return;
    var svc = getRegexService();
    if (svc && typeof svc.onRegexRulesChanged === 'function') {
      ruleListenerUnsubscribe = svc.onRegexRulesChanged(function(evt) {
        if (!evt || typeof evt !== 'object') return;
        var cleanScope = normalizeStrictScope(evt.scope);
        if (!cleanScope) return;
        if (!evt.affectsExecution) return;
        var incomingEpoch = Number(evt.epoch) || 0;
        var curEpoch = Number(localScopeRuleEpochs[cleanScope]) || 1;
        localScopeRuleEpochs[cleanScope] = Math.max(curEpoch + 1, incomingEpoch);
        markStoredPresentationsStaleForScope(cleanScope);
      });
    }
  }

  function computeHash32(text) {
    var str = String(text == null ? '' : text);
    var hash = 2166136261;
    var step = str.length > 2048 ? Math.floor(str.length / 512) : 1;
    for (var i = 0; i < str.length; i += step) {
      hash ^= str.charCodeAt(i);
      hash = Math.imul(hash, 16777619);
    }
    return (hash >>> 0).toString(36);
  }

  function computeDefaultMessageRevision(rawMsg, rawText) {
    var m = rawMsg && typeof rawMsg === 'object' ? rawMsg : {};
    if (m.messageRevision !== undefined && m.messageRevision !== null && String(m.messageRevision).trim() !== '') {
      return String(m.messageRevision).trim();
    }
    if (m.revision !== undefined && m.revision !== null && String(m.revision).trim() !== '') {
      return String(m.revision).trim();
    }
    var stamp = Number(m.editedAt) || Number(m.updatedAt) || Number(m.createdAt) || 0;
    var safeText = typeof rawText === 'string' ? rawText : '';
    return 'rev_' + stamp + '_' + safeText.length + '_' + computeHash32(safeText);
  }

  function buildCompositeKey(scope, conversationId, messageId, contextId) {
    var sc = scope || '__invalid_scope__';
    var ctx = String(contextId || DEFAULT_CONTEXT_ID).trim() || DEFAULT_CONTEXT_ID;
    var conv = String(conversationId || '__no_conv__').trim() || '__no_conv__';
    var mid = String(messageId || '__no_msg__').trim() || '__no_msg__';
    return sc + '::' + ctx + '::' + conv + '::' + mid;
  }

  function getOrCreateContextState(contextId) {
    var cid = String(contextId || DEFAULT_CONTEXT_ID).trim() || DEFAULT_CONTEXT_ID;
    var entry = contextRecords[cid];
    if (!entry) {
      contextTokenSeq += 1;
      entry = {
        contextId: cid,
        token: contextTokenSeq,
        disposed: false
      };
      contextRecords[cid] = entry;
    } else if (entry.disposed) {
      contextTokenSeq += 1;
      entry.token = contextTokenSeq;
      entry.disposed = false;
    }
    return entry;
  }

  function bumpContextGeneration(contextId) {
    var cid = String(contextId || DEFAULT_CONTEXT_ID).trim() || DEFAULT_CONTEXT_ID;
    contextTokenSeq += 1;
    var entry = contextRecords[cid];
    if (!entry) {
      entry = {
        contextId: cid,
        token: contextTokenSeq,
        disposed: true
      };
      contextRecords[cid] = entry;
    } else {
      entry.token = contextTokenSeq;
      entry.disposed = true;
    }
    return entry;
  }

  function isContextTokenStillActive(contextId, token) {
    var cid = String(contextId || DEFAULT_CONTEXT_ID).trim() || DEFAULT_CONTEXT_ID;
    var entry = contextRecords[cid];
    if (!entry || entry.disposed) return false;
    return entry.token === token;
  }

  function resolveRawTypeLabel(rawMsg, opts) {
    var m = rawMsg && typeof rawMsg === 'object' ? rawMsg : {};
    var o = opts && typeof opts === 'object' ? opts : {};
    var cand = o.messageType || o.contentType || m.messageType || m.contentType || m.type || '';
    return String(cand).trim().toLowerCase();
  }

  function isUnsupportedNonText(rawMsg, rawContentInput, explicitType) {
    if (explicitType && Object.prototype.hasOwnProperty.call(NON_TEXT_MESSAGE_TYPES, explicitType)) {
      return true;
    }
    if (rawContentInput !== undefined && rawContentInput !== null && typeof rawContentInput !== 'string') {
      return true;
    }
    if (rawMsg && typeof rawMsg === 'object') {
      if (rawMsg.content !== undefined && rawMsg.content !== null && typeof rawMsg.content !== 'string') {
        return true;
      }
      if (rawMsg.binaryData || rawMsg.blob || rawMsg.imageUrl || rawMsg.audioUrl || rawMsg.mediaUrl) {
        if (typeof rawMsg.content !== 'string' || !rawMsg.content.length) {
          return true;
        }
      }
    }
    return false;
  }

  // ===== 知屿（zhiyu）与织梦（dream）消息适配器（只读，严禁修改原始消息对象） =====
  function adaptMessageByBusiness(expectedScope, rawMsg, contextOpts) {
    var cleanScope = normalizeStrictScope(expectedScope);
    var opts = contextOpts && typeof contextOpts === 'object' ? contextOpts : {};

    if (!cleanScope) {
      return {
        supported: false,
        scope: null,
        skipCode: 'INVALID_SCOPE',
        skipMessage: '必须显式提供合法业务作用域 zhiyu 或 dream'
      };
    }

    if (!rawMsg || typeof rawMsg !== 'object') {
      return {
        supported: false,
        scope: cleanScope,
        skipCode: 'INVALID_MESSAGE_OBJECT',
        skipMessage: '消息对象缺失或格式非法'
      };
    }

    var role = rawMsg.role === 'assistant' || rawMsg.role === 'system' || rawMsg.role === 'user'
      ? rawMsg.role
      : 'unknown';
    var messageId = String(opts.messageId != null ? opts.messageId : (rawMsg.id != null ? rawMsg.id : '')).trim();
    var conversationId = '';
    if (cleanScope === 'zhiyu') {
      conversationId = String(
        opts.conversationId != null ? opts.conversationId :
        (opts.chatId != null ? opts.chatId :
        (rawMsg.conversationId != null ? rawMsg.conversationId :
        (rawMsg.chatId != null ? rawMsg.chatId : '')))
      ).trim();
    } else {
      conversationId = String(
        opts.conversationId != null ? opts.conversationId :
        (opts.storyId != null ? opts.storyId :
        (rawMsg.conversationId != null ? rawMsg.conversationId :
        (rawMsg.storyId != null ? rawMsg.storyId : '')))
      ).trim();
    }

    var explicitType = resolveRawTypeLabel(rawMsg, opts);
    if (isUnsupportedNonText(rawMsg, rawMsg.content, explicitType)) {
      return Object.freeze({
        supported: false,
        scope: cleanScope,
        conversationId: conversationId,
        messageId: messageId,
        messageRevision: '',
        role: role,
        messageType: explicitType || 'non_text',
        rawContent: '',
        skipCode: 'UNSUPPORTED_MESSAGE_TYPE',
        skipMessage: '非文本消息类型暂不执行正则处理'
      });
    }

    if (rawMsg.streaming === true || opts.isStreaming === true) {
      var streamTextSnapshot = typeof rawMsg.content === 'string' ? rawMsg.content : '';
      return Object.freeze({
        supported: false,
        scope: cleanScope,
        conversationId: conversationId,
        messageId: messageId,
        messageRevision: computeDefaultMessageRevision(rawMsg, streamTextSnapshot),
        role: role,
        messageType: explicitType || 'text',
        rawContent: streamTextSnapshot,
        skipCode: 'STREAMING_DEFERRED',
        skipMessage: '流式输出尚未完成，第 10.2 阶段仅处理完整文本快照'
      });
    }

    var rawText = typeof rawMsg.content === 'string' ? rawMsg.content : '';
    var revision = opts.messageRevision != null && String(opts.messageRevision).trim() !== ''
      ? String(opts.messageRevision).trim()
      : computeDefaultMessageRevision(rawMsg, rawText);

    return Object.freeze({
      supported: true,
      scope: cleanScope,
      conversationId: conversationId,
      messageId: messageId,
      messageRevision: revision,
      role: role,
      messageType: explicitType || 'text',
      rawContent: rawText,
      skipCode: null,
      skipMessage: null
    });
  }

  function adaptZhiyuMessage(rawMsg, contextOpts) {
    return adaptMessageByBusiness('zhiyu', rawMsg, contextOpts);
  }

  function adaptDreamMessage(rawMsg, contextOpts) {
    return adaptMessageByBusiness('dream', rawMsg, contextOpts);
  }

  function adaptMessageInput(scope, rawMsg, contextOpts) {
    return adaptMessageByBusiness(scope, rawMsg, contextOpts);
  }

  // ===== 公共消息展示数据模型构造 =====
  function buildPresentationModel(params) {
    var p = params && typeof params === 'object' ? params : {};
    var regexMeta = p.regexResult && typeof p.regexResult === 'object' ? p.regexResult : {};
    var rawText = typeof p.rawContent === 'string' ? p.rawContent : '';
    var dispText = typeof p.displayContent === 'string' ? p.displayContent : rawText;

    return Object.freeze({
      schemaVersion: PIPELINE_SCHEMA_VERSION,
      scope: p.scope || null,
      contextId: String(p.contextId || DEFAULT_CONTEXT_ID),
      contextToken: Number(p.contextToken) || 0,
      conversationId: String(p.conversationId || ''),
      messageId: String(p.messageId || ''),
      messageRevision: String(p.messageRevision || ''),
      requestId: String(p.requestId || ''),
      role: String(p.role || 'unknown'),
      messageType: String(p.messageType || 'text'),

      // 核心不变量：rawContent 来自不可变原文快照，displayContent 永不标记为可信 HTML
      rawContent: rawText,
      displayContent: dispText,

      status: String(p.status || 'fallback'),
      changed: dispText !== rawText,
      contentTrust: 'untrusted',
      isFallback: !!p.isFallback,
      fallbackReason: p.fallbackReason || null,
      ruleEpoch: Number(p.ruleEpoch) || 0,
      keyGeneration: Number(p.keyGeneration) || 0,
      stale: !!p.stale,
      createdAt: Number(p.createdAt) || Date.now(),

      regexResult: Object.freeze({
        status: String(regexMeta.status || 'unknown'),
        matchedRules: Number(regexMeta.matchedRules) || 0,
        failedRules: Number(regexMeta.failedRules) || 0,
        attemptedRules: Number(regexMeta.attemptedRules) || 0,
        totalRules: Number(regexMeta.totalRules) || 0,
        durationMs: Number(regexMeta.durationMs) || 0
      }),
      error: p.error ? Object.freeze({
        code: String(p.error.code || 'PIPELINE_ERROR'),
        message: String(p.error.message || '展示管线异常')
      }) : null
    });
  }

  function rememberEphemeralSlot(compositeKey, model) {
    if (!compositeKey || !model) return;
    if (!Object.prototype.hasOwnProperty.call(ephemeralPresentationsByKey, compositeKey)) {
      keyOrderFifo.push(compositeKey);
      while (keyOrderFifo.length > MAX_EPHEMERAL_SLOTS) {
        var oldestKey = keyOrderFifo.shift();
        if (oldestKey) {
          delete ephemeralPresentationsByKey[oldestKey];
        }
      }
    }
    ephemeralPresentationsByKey[compositeKey] = model;
  }

  function markStoredPresentationsStaleForScope(cleanScope) {
    var keys = Object.keys(ephemeralPresentationsByKey);
    for (var i = 0; i < keys.length; i++) {
      var k = keys[i];
      var item = ephemeralPresentationsByKey[k];
      if (item && item.scope === cleanScope) {
        ephemeralPresentationsByKey[k] = Object.freeze(Object.assign({}, item, { stale: true }));
      }
    }
  }

  function invalidateScopePresentations(scope, reason) {
    var cleanScope = normalizeStrictScope(scope);
    if (!cleanScope) return 0;
    localScopeRuleEpochs[cleanScope] = getEffectiveScopeRuleEpoch(cleanScope) + 1;
    markStoredPresentationsStaleForScope(cleanScope);

    // 取消当前该 scope 下仍在运行中的任务，避免陈旧规则结果继续回写
    var cancelledCount = 0;
    var reqIds = Object.keys(tasksByRequestId);
    for (var i = 0; i < reqIds.length; i++) {
      var t = tasksByRequestId[reqIds[i]];
      if (t && t.scope === cleanScope && !t.settled) {
        t.ruleInvalidated = true;
        t.invalidatedReason = String(reason || 'rule_changed');
        if (cancelMessagePresentation(t.requestId)) {
          cancelledCount += 1;
        }
      }
    }
    return cancelledCount;
  }

  function cancelTaskEntry(taskEntry, cancelStatus) {
    if (!taskEntry || taskEntry.settled) return false;
    taskEntry.settled = true;
    taskEntry.cancelled = cancelStatus !== 'stale';
    taskEntry.staleAbort = cancelStatus === 'stale';

    delete tasksByRequestId[taskEntry.requestId];
    if (activeTaskByCompositeKey[taskEntry.compositeKey] === taskEntry) {
      delete activeTaskByCompositeKey[taskEntry.compositeKey];
    }

    var engine = getEngine();
    if (engine && typeof engine.cancelRegexExecution === 'function') {
      try {
        engine.cancelRegexExecution(taskEntry.requestId);
      } catch (_) {}
    }

    if (typeof taskEntry.resolvePending === 'function') {
      var fallbackModel = buildPresentationModel({
        scope: taskEntry.scope,
        contextId: taskEntry.contextId,
        contextToken: taskEntry.contextToken,
        conversationId: taskEntry.conversationId,
        messageId: taskEntry.messageId,
        messageRevision: taskEntry.messageRevision,
        requestId: taskEntry.requestId,
        role: taskEntry.role,
        messageType: taskEntry.messageType,
        rawContent: taskEntry.rawContent,
        displayContent: taskEntry.rawContent,
        status: cancelStatus === 'stale' ? 'stale' : 'cancelled',
        isFallback: true,
        fallbackReason: cancelStatus === 'stale' ? 'STALE_DISCARDED' : 'CANCELLED',
        ruleEpoch: taskEntry.ruleEpoch,
        keyGeneration: taskEntry.keyGeneration,
        stale: true,
        regexResult: { status: cancelStatus === 'stale' ? 'stale' : 'cancelled' },
        error: {
          code: cancelStatus === 'stale' ? 'STALE_TASK_DISCARDED' : 'CANCELLED',
          message: cancelStatus === 'stale' ? '展示任务已因消息或规则更新而失效' : '展示任务已取消'
        }
      });
      var fn = taskEntry.resolvePending;
      taskEntry.resolvePending = null;
      fn(fallbackModel);
    }
    return true;
  }

  function cancelMessagePresentation(requestId) {
    var rid = requestId != null ? String(requestId).trim() : '';
    if (!rid) return false;
    var entry = tasksByRequestId[rid];
    if (!entry) {
      var engine = getEngine();
      if (engine && typeof engine.cancelRegexExecution === 'function') {
        try { return !!engine.cancelRegexExecution(rid); } catch (_) { return false; }
      }
      return false;
    }
    return cancelTaskEntry(entry, entry.ruleInvalidated || entry.superseded ? 'stale' : 'cancelled');
  }

  function disposeMessagePresentationContext(contextId) {
    var cid = String(contextId || DEFAULT_CONTEXT_ID).trim() || DEFAULT_CONTEXT_ID;
    bumpContextGeneration(cid);

    var cancelled = 0;
    var reqIds = Object.keys(tasksByRequestId);
    for (var i = 0; i < reqIds.length; i++) {
      var t = tasksByRequestId[reqIds[i]];
      if (t && t.contextId === cid && !t.settled) {
        t.contextDisposed = true;
        if (cancelTaskEntry(t, 'cancelled')) {
          cancelled += 1;
        }
      }
    }

    var prefix = '::' + cid + '::';
    var eKeys = Object.keys(ephemeralPresentationsByKey);
    for (var j = 0; j < eKeys.length; j++) {
      if (eKeys[j].indexOf(prefix) !== -1) {
        delete ephemeralPresentationsByKey[eKeys[j]];
        delete latestRevisionByCompositeKey[eKeys[j]];
      }
    }
    return cancelled;
  }

  function invalidateMessagePresentation(params) {
    var p = params && typeof params === 'object' ? params : {};
    var cleanScope = normalizeStrictScope(p.scope);
    if (!cleanScope) return false;
    var convId = String(p.conversationId || p.chatId || p.storyId || '').trim();
    var msgId = String(p.messageId || '').trim();
    var ctxId = String(p.contextId || DEFAULT_CONTEXT_ID).trim() || DEFAULT_CONTEXT_ID;
    if (!msgId) return false;

    var compositeKey = buildCompositeKey(cleanScope, convId, msgId, ctxId);
    keyGenerationByCompositeKey[compositeKey] = (Number(keyGenerationByCompositeKey[compositeKey]) || 0) + 1;
    if (p.nextRevision != null) {
      latestRevisionByCompositeKey[compositeKey] = String(p.nextRevision);
    } else {
      delete latestRevisionByCompositeKey[compositeKey];
    }

    var active = activeTaskByCompositeKey[compositeKey];
    if (active && !active.settled) {
      active.superseded = true;
      cancelTaskEntry(active, p.deleted ? 'cancelled' : 'stale');
    }

    if (ephemeralPresentationsByKey[compositeKey]) {
      if (p.deleted) {
        delete ephemeralPresentationsByKey[compositeKey];
      } else {
        ephemeralPresentationsByKey[compositeKey] = Object.freeze(Object.assign({}, ephemeralPresentationsByKey[compositeKey], { stale: true }));
      }
    }
    return true;
  }

  function cancelConversationPresentations(scope, conversationId, contextId) {
    var cleanScope = normalizeStrictScope(scope);
    var convId = String(conversationId || '').trim();
    var ctxId = contextId != null ? String(contextId).trim() : '';
    if (!cleanScope || !convId) return 0;

    var cancelled = 0;
    var reqIds = Object.keys(tasksByRequestId);
    for (var i = 0; i < reqIds.length; i++) {
      var t = tasksByRequestId[reqIds[i]];
      if (
        t &&
        t.scope === cleanScope &&
        t.conversationId === convId &&
        (!ctxId || t.contextId === ctxId) &&
        !t.settled
      ) {
        t.superseded = true;
        if (t.compositeKey) {
          keyGenerationByCompositeKey[t.compositeKey] = (Number(keyGenerationByCompositeKey[t.compositeKey]) || 0) + 1;
        }
        if (cancelTaskEntry(t, 'cancelled')) {
          cancelled += 1;
        }
      }
    }

    var allKeys = Object.keys(ephemeralPresentationsByKey);
    for (var j = 0; j < allKeys.length; j++) {
      var k = allKeys[j];
      var item = ephemeralPresentationsByKey[k];
      if (
        item &&
        item.scope === cleanScope &&
        item.conversationId === convId &&
        (!ctxId || item.contextId === ctxId)
      ) {
        keyGenerationByCompositeKey[k] = (Number(keyGenerationByCompositeKey[k]) || 0) + 1;
        delete latestRevisionByCompositeKey[k];
        delete ephemeralPresentationsByKey[k];
      }
    }
    return cancelled;
  }

  function getLatestPresentation(params) {
    var p = params && typeof params === 'object' ? params : {};
    var cleanScope = normalizeStrictScope(p.scope);
    if (!cleanScope) return null;
    var convId = String(p.conversationId || p.chatId || p.storyId || '').trim();
    var msgId = String(p.messageId || '').trim();
    var ctxId = String(p.contextId || DEFAULT_CONTEXT_ID).trim() || DEFAULT_CONTEXT_ID;
    if (!msgId) return null;
    var compositeKey = buildCompositeKey(cleanScope, convId, msgId, ctxId);
    return ephemeralPresentationsByKey[compositeKey] || null;
  }

  function isPresentationStale(presentation) {
    if (!presentation || typeof presentation !== 'object') return true;
    if (presentation.stale || presentation.status === 'cancelled' || presentation.status === 'stale') {
      return true;
    }
    var cleanScope = normalizeStrictScope(presentation.scope);
    if (!cleanScope) return true;
    if (Number(presentation.ruleEpoch) !== getEffectiveScopeRuleEpoch(cleanScope)) {
      return true;
    }
    if (!isContextTokenStillActive(presentation.contextId, presentation.contextToken)) {
      return true;
    }
    var compositeKey = buildCompositeKey(
      cleanScope,
      presentation.conversationId,
      presentation.messageId,
      presentation.contextId
    );
    var curGen = Number(keyGenerationByCompositeKey[compositeKey]) || 0;
    if (curGen > 0 && Number(presentation.keyGeneration) !== curGen) {
      return true;
    }
    var curRev = latestRevisionByCompositeKey[compositeKey];
    if (curRev && curRev !== presentation.messageRevision) {
      return true;
    }
    return false;
  }

  function isPresentationValid(presentation) {
    return !isPresentationStale(presentation) &&
      (presentation.status === 'ready' || presentation.status === 'fallback');
  }

  // ===== 核心展示数据准备入口（仅计算并返回独立展示模型，绝不改写原始消息或 DOM） =====
  function prepareMessagePresentation(params) {
    ensureRuleChangeSubscription();

    var p = params && typeof params === 'object' ? params : {};
    var cleanScope = normalizeStrictScope(p.scope);
    var contextId = String(p.contextId || DEFAULT_CONTEXT_ID).trim() || DEFAULT_CONTEXT_ID;
    var contextState = getOrCreateContextState(contextId);
    var contextToken = contextState.token;

    var rawMessageObj = p.message && typeof p.message === 'object' ? p.message : null;
    var requestId = p.requestId ? String(p.requestId).trim() : nextRequestId(cleanScope);

    // 1. 严格作用域校验（拒绝缺失或未知 scope，严禁回退至另一业务）
    if (!cleanScope) {
      var badRawText = typeof p.rawContent === 'string'
        ? p.rawContent
        : (rawMessageObj && typeof rawMessageObj.content === 'string' ? rawMessageObj.content : '');
      return Promise.resolve(buildPresentationModel({
        scope: null,
        contextId: contextId,
        contextToken: contextToken,
        conversationId: String(p.conversationId || ''),
        messageId: String(p.messageId || (rawMessageObj && rawMessageObj.id) || ''),
        messageRevision: String(p.messageRevision || ''),
        requestId: requestId,
        rawContent: badRawText,
        displayContent: badRawText,
        status: 'invalid_scope',
        isFallback: true,
        fallbackReason: 'INVALID_SCOPE',
        stale: true,
        regexResult: { status: 'invalid_scope' },
        error: { code: 'INVALID_SCOPE', message: '必须显式提供合法业务作用域 zhiyu 或 dream' }
      }));
    }

    // 2. 通过适配器抽取原始文本快照与身份元数据（严禁修改原始消息对象）
    var adapted;
    if (rawMessageObj) {
      adapted = adaptMessageByBusiness(cleanScope, rawMessageObj, {
        conversationId: p.conversationId,
        chatId: p.chatId,
        storyId: p.storyId,
        messageId: p.messageId,
        messageRevision: p.messageRevision,
        messageType: p.messageType,
        contentType: p.contentType,
        isStreaming: p.isStreaming
      });
    } else {
      var syntheticMsg = {
        id: String(p.messageId || '').trim(),
        role: p.role || 'assistant',
        content: p.rawContent,
        messageType: p.messageType || 'text',
        contentType: p.contentType || '',
        streaming: p.isStreaming === true
      };
      adapted = adaptMessageByBusiness(cleanScope, syntheticMsg, {
        conversationId: p.conversationId,
        chatId: p.chatId,
        storyId: p.storyId,
        messageId: p.messageId,
        messageRevision: p.messageRevision,
        messageType: p.messageType,
        contentType: p.contentType,
        isStreaming: p.isStreaming
      });
    }

    var convId = adapted.conversationId || String(p.conversationId || '').trim();
    var msgId = adapted.messageId || String(p.messageId || '').trim();
    var msgRev = adapted.messageRevision || '';
    var compositeKey = buildCompositeKey(cleanScope, convId, msgId, contextId);

    // 若是非文本消息、流式未完成或缺少核心文本输入，安全跳过且不报错崩溃
    if (!adapted.supported) {
      var skippedRaw = typeof adapted.rawContent === 'string' ? adapted.rawContent : '';
      return Promise.resolve(buildPresentationModel({
        scope: cleanScope,
        contextId: contextId,
        contextToken: contextToken,
        conversationId: convId,
        messageId: msgId,
        messageRevision: msgRev,
        requestId: requestId,
        role: adapted.role,
        messageType: adapted.messageType,
        rawContent: skippedRaw,
        displayContent: skippedRaw,
        status: 'skipped',
        isFallback: true,
        fallbackReason: adapted.skipCode || 'SKIPPED',
        ruleEpoch: getEffectiveScopeRuleEpoch(cleanScope),
        regexResult: { status: 'skipped' },
        error: null
      }));
    }

    var immutableRawContent = adapted.rawContent;
    var startRuleEpoch = getEffectiveScopeRuleEpoch(cleanScope);

    // 同一复合身份的新请求直接覆盖/取消同消息的在途旧任务（最新任务优先）
    var existingActive = activeTaskByCompositeKey[compositeKey];
    if (existingActive && !existingActive.settled) {
      existingActive.superseded = true;
      cancelTaskEntry(existingActive, 'stale');
    }

    keyGenerationByCompositeKey[compositeKey] = (Number(keyGenerationByCompositeKey[compositeKey]) || 0) + 1;
    var stepGeneration = keyGenerationByCompositeKey[compositeKey];
    latestRevisionByCompositeKey[compositeKey] = msgRev;

    var engine = getEngine();
    if (!engine) {
      var unavailableModel = buildPresentationModel({
        scope: cleanScope,
        contextId: contextId,
        contextToken: contextToken,
        conversationId: convId,
        messageId: msgId,
        messageRevision: msgRev,
        requestId: requestId,
        role: adapted.role,
        messageType: adapted.messageType,
        rawContent: immutableRawContent,
        displayContent: immutableRawContent,
        status: 'fallback',
        isFallback: true,
        fallbackReason: 'ENGINE_UNAVAILABLE',
        ruleEpoch: startRuleEpoch,
        keyGeneration: stepGeneration,
        regexResult: { status: 'engine_unavailable' },
        error: { code: 'ENGINE_UNAVAILABLE', message: '正则执行引擎尚未加载，已安全回退原始消息文本' }
      });
      rememberEphemeralSlot(compositeKey, unavailableModel);
      return Promise.resolve(unavailableModel);
    }

    return new Promise(function(resolve) {
      var taskEntry = {
        requestId: requestId,
        scope: cleanScope,
        contextId: contextId,
        contextToken: contextToken,
        conversationId: convId,
        messageId: msgId,
        messageRevision: msgRev,
        compositeKey: compositeKey,
        keyGeneration: stepGeneration,
        ruleEpoch: startRuleEpoch,
        role: adapted.role,
        messageType: adapted.messageType,
        rawContent: immutableRawContent,
        settled: false,
        cancelled: false,
        superseded: false,
        ruleInvalidated: false,
        contextDisposed: false,
        resolvePending: resolve
      };

      tasksByRequestId[requestId] = taskEntry;
      activeTaskByCompositeKey[compositeKey] = taskEntry;

      engine.executeRegexPipeline({
        scope: cleanScope,
        input: immutableRawContent,
        context: Object.freeze({
          source: 'message_presentation_pipeline',
          scope: cleanScope,
          conversationId: convId,
          messageId: msgId,
          messageRevision: msgRev,
          role: adapted.role,
          messageType: adapted.messageType
        }),
        limits: p.limits,
        requestId: requestId
      }).then(function(engineRes) {
        if (taskEntry.settled) return;

        // 16. 提交前执行全量身份与生命周期一致性校验，严防陈旧异步结果覆盖新消息
        var contextAlive = isContextTokenStillActive(contextId, taskEntry.contextToken);
        var revMatches = latestRevisionByCompositeKey[compositeKey] === taskEntry.messageRevision;
        var genMatches = keyGenerationByCompositeKey[compositeKey] === taskEntry.keyGeneration;
        var scopeMatches = !engineRes || !engineRes.scope || engineRes.scope === cleanScope;

        if (
          taskEntry.cancelled ||
          taskEntry.superseded ||
          taskEntry.contextDisposed ||
          !contextAlive ||
          !revMatches ||
          !genMatches ||
          !scopeMatches
        ) {
          cancelTaskEntry(taskEntry, (taskEntry.cancelled || !contextAlive) ? 'cancelled' : 'stale');
          return;
        }

        taskEntry.settled = true;
        delete tasksByRequestId[requestId];
        if (activeTaskByCompositeKey[compositeKey] === taskEntry) {
          delete activeTaskByCompositeKey[compositeKey];
        }
        taskEntry.resolvePending = null;

        var res = engineRes && typeof engineRes === 'object' ? engineRes : {};
        var engStatus = String(res.status || 'error');
        var sum = res.summary && typeof res.summary === 'object' ? res.summary : {};
        var curRuleEpoch = getEffectiveScopeRuleEpoch(cleanScope);
        var ruleDrifted = curRuleEpoch !== startRuleEpoch || taskEntry.ruleInvalidated;

        var displayStr = immutableRawContent;
        var finalStatus = 'fallback';
        var isFallback = true;
        var fallbackReason = null;

        if (engStatus === 'success' || engStatus === 'partial_success') {
          if (typeof res.output === 'string') {
            // 严格允许空字符串 "" 作为合法结果，绝不使用 res.output || immutableRawContent
            displayStr = res.output;
            finalStatus = 'ready';
            isFallback = false;
          } else {
            displayStr = immutableRawContent;
            finalStatus = 'fallback';
            isFallback = true;
            fallbackReason = 'INVALID_ENGINE_OUTPUT';
          }
        } else if (engStatus === 'no_rules' || engStatus === 'no_match') {
          displayStr = typeof res.output === 'string' ? res.output : immutableRawContent;
          finalStatus = 'ready';
          isFallback = false;
        } else if (engStatus === 'cancelled') {
          displayStr = immutableRawContent;
          finalStatus = 'cancelled';
          isFallback = true;
          fallbackReason = 'CANCELLED';
        } else if (engStatus === 'invalid_scope') {
          displayStr = immutableRawContent;
          finalStatus = 'invalid_scope';
          isFallback = true;
          fallbackReason = 'INVALID_SCOPE';
        } else {
          // timeout / over_limit / worker_unavailable / error 均安全回退为不可变原文快照
          displayStr = immutableRawContent;
          finalStatus = 'fallback';
          isFallback = true;
          fallbackReason = (res.error && res.error.code) || engStatus;
        }

        var model = buildPresentationModel({
          scope: cleanScope,
          contextId: contextId,
          contextToken: contextToken,
          conversationId: convId,
          messageId: msgId,
          messageRevision: msgRev,
          requestId: requestId,
          role: adapted.role,
          messageType: adapted.messageType,
          rawContent: immutableRawContent,
          displayContent: displayStr,
          status: finalStatus,
          isFallback: isFallback,
          fallbackReason: fallbackReason,
          ruleEpoch: startRuleEpoch,
          keyGeneration: stepGeneration,
          stale: ruleDrifted || finalStatus === 'cancelled',
          regexResult: {
            status: engStatus,
            matchedRules: sum.matchedRules,
            failedRules: sum.failedRules,
            attemptedRules: sum.attemptedRules,
            totalRules: sum.totalRules,
            durationMs: sum.durationMs
          },
          error: res.error || null
        });

        if (finalStatus !== 'cancelled' && finalStatus !== 'invalid_scope') {
          rememberEphemeralSlot(compositeKey, model);
        }
        resolve(model);
      }).catch(function(err) {
        if (taskEntry.settled) return;
        taskEntry.settled = true;
        delete tasksByRequestId[requestId];
        if (activeTaskByCompositeKey[compositeKey] === taskEntry) {
          delete activeTaskByCompositeKey[compositeKey];
        }
        taskEntry.resolvePending = null;

        var errFallback = buildPresentationModel({
          scope: cleanScope,
          contextId: contextId,
          contextToken: contextToken,
          conversationId: convId,
          messageId: msgId,
          messageRevision: msgRev,
          requestId: requestId,
          role: adapted.role,
          messageType: adapted.messageType,
          rawContent: immutableRawContent,
          displayContent: immutableRawContent,
          status: 'fallback',
          isFallback: true,
          fallbackReason: 'PIPELINE_EXCEPTION',
          ruleEpoch: startRuleEpoch,
          keyGeneration: stepGeneration,
          regexResult: { status: 'error' },
          error: {
            code: (err && err.code) || 'PIPELINE_EXCEPTION',
            message: String((err && err.message) || '展示管线执行异常，已回退原文')
          }
        });
        resolve(errFallback);
      });
    });
  }

  function reprepareMessagePresentation(params) {
    // 严格保证从原始消息重新执行，禁止对旧 displayContent 叠加正则
    return prepareMessagePresentation(params);
  }

  function getRuntimeStateSnapshot() {
    return Object.freeze({
      pendingTaskCount: Object.keys(tasksByRequestId).length,
      activeCompositeKeys: Object.keys(activeTaskByCompositeKey).length,
      ephemeralSlotCount: Object.keys(ephemeralPresentationsByKey).length,
      scopeEpochs: Object.freeze({
        zhiyu: getEffectiveScopeRuleEpoch('zhiyu'),
        dream: getEffectiveScopeRuleEpoch('dream')
      })
    });
  }

  ensureRuleChangeSubscription();

  global.AiWorkspaceRegexMessagePipeline = {
    PIPELINE_SCHEMA_VERSION: PIPELINE_SCHEMA_VERSION,
    DEFAULT_CONTEXT_ID: DEFAULT_CONTEXT_ID,
    adaptZhiyuMessage: adaptZhiyuMessage,
    adaptDreamMessage: adaptDreamMessage,
    adaptMessageInput: adaptMessageInput,
    prepareMessagePresentation: prepareMessagePresentation,
    reprepareMessagePresentation: reprepareMessagePresentation,
    cancelMessagePresentation: cancelMessagePresentation,
    disposeMessagePresentationContext: disposeMessagePresentationContext,
    invalidateMessagePresentation: invalidateMessagePresentation,
    invalidateScopePresentations: invalidateScopePresentations,
    cancelConversationPresentations: cancelConversationPresentations,
    getLatestPresentation: getLatestPresentation,
    isPresentationStale: isPresentationStale,
    isPresentationValid: isPresentationValid,
    getScopeRuleEpoch: getEffectiveScopeRuleEpoch,
    getRuntimeStateSnapshot: getRuntimeStateSnapshot
  };
})(typeof window !== 'undefined' ? window : globalThis);
