// ai-workspace-regex-stream.js — 知屿/织梦流式正则受控调度、组件边界等待与防抖抗闪烁控制器（第 10.5 阶段）
(function(global) {
  'use strict';

  var STREAM_MODULE_VERSION = '10.5.0';

  var STREAM_STATES = Object.freeze({
    IDLE: 'idle',
    STREAMING: 'streaming',
    SCHEDULED: 'scheduled',
    PROCESSING: 'processing',
    WAITING_COMPONENT: 'waiting_component',
    FINALIZING: 'finalizing',
    COMPLETED: 'completed',
    INTERRUPTED: 'interrupted',
    FALLBACK: 'fallback',
    CANCELLED: 'cancelled',
    DISPOSED: 'disposed'
  });

  var DEFAULT_STREAM_CONFIG = Object.freeze({
    minIntervalMs: 300,
    maxIntervalMs: 800,
    maxConsecutiveFailures: 3,
    maxConcurrencyPerMsg: 1
  });

  var controllerSeq = 0;
  var contextTokenSeq = 0;
  var contextRegistry = Object.create(null);
  var controllerRegistry = Object.create(null);
  var verifiedTagCacheByScope = {
    zhiyu: { epoch: -1, tags: [], pendingPromise: null },
    dream: { epoch: -1, tags: [], pendingPromise: null }
  };

  function normalizeStrictScope(scope) {
    if (typeof scope !== 'string') return '';
    var clean = scope.trim();
    return (clean === 'zhiyu' || clean === 'dream') ? clean : '';
  }

  function clampNumber(val, min, max, fallback) {
    var num = Number(val);
    if (!Number.isFinite(num)) return fallback;
    if (num < min) return min;
    if (num > max) return max;
    return Math.round(num);
  }

  function getOrCreateContextEntry(contextId) {
    var cid = String(contextId || 'default_stream_ctx').trim() || 'default_stream_ctx';
    var entry = contextRegistry[cid];
    if (!entry || entry.disposed) {
      contextTokenSeq += 1;
      entry = {
        contextId: cid,
        token: contextTokenSeq,
        disposed: false
      };
      contextRegistry[cid] = entry;
    }
    return entry;
  }

  function isContextActive(contextId, token) {
    var cid = String(contextId || 'default_stream_ctx').trim() || 'default_stream_ctx';
    var entry = contextRegistry[cid];
    if (!entry || entry.disposed) return false;
    return entry.token === token;
  }

  function getEngineMod(overrideEngine) {
    if (overrideEngine && typeof overrideEngine.executeRegexPipeline === 'function') {
      return overrideEngine;
    }
    if (global.AiWorkspaceRegexEngine && typeof global.AiWorkspaceRegexEngine.executeRegexPipeline === 'function') {
      return global.AiWorkspaceRegexEngine;
    }
    return null;
  }

  function getPipelineMod(overridePipe) {
    if (overridePipe && typeof overridePipe.prepareMessagePresentation === 'function') {
      return overridePipe;
    }
    if (global.AiWorkspaceRegexMessagePipeline && typeof global.AiWorkspaceRegexMessagePipeline.prepareMessagePresentation === 'function') {
      return global.AiWorkspaceRegexMessagePipeline;
    }
    return null;
  }

  function getRendererMod(overrideRenderer) {
    if (overrideRenderer && typeof overrideRenderer.analyzeStreamingContent === 'function') {
      return overrideRenderer;
    }
    if (global.AiWorkspaceRegexRenderer) {
      return global.AiWorkspaceRegexRenderer;
    }
    return null;
  }

  function getToolsMod() {
    if (global.AiWorkspaceRegexTools && typeof global.AiWorkspaceRegexTools.generateRegexFromTool === 'function') {
      return global.AiWorkspaceRegexTools;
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

  function getEffectiveRuleEpoch(scope, customPipeline) {
    var cleanScope = normalizeStrictScope(scope);
    if (!cleanScope) return 0;
    var epoch = 1;
    var svc = getRegexService();
    if (svc && typeof svc.getRegexRuleEpoch === 'function') {
      try {
        epoch = Math.max(epoch, Number(svc.getRegexRuleEpoch(cleanScope)) || 0);
      } catch (_) {}
    }
    var pipe = getPipelineMod(customPipeline);
    if (pipe && typeof pipe.getScopeRuleEpoch === 'function') {
      try {
        epoch = Math.max(epoch, Number(pipe.getScopeRuleEpoch(cleanScope)) || 0);
      } catch (_) {}
    }
    return epoch;
  }

  function getCurrentStyleRevision(scope, customRenderer) {
    var cleanScope = normalizeStrictScope(scope);
    if (!cleanScope) return 0;
    var rnd = getRendererMod(customRenderer);
    if (rnd && typeof rnd.getScopedGlobalCssSpec === 'function') {
      try {
        var spec = rnd.getScopedGlobalCssSpec(cleanScope);
        return spec ? (Number(spec.revision) || 0) : 0;
      } catch (_) {}
    }
    var svc = getRegexService();
    if (svc && typeof svc.getRegexGlobalCssSync === 'function') {
      try {
        var rec = svc.getRegexGlobalCssSync(cleanScope);
        return rec ? (Number(rec.revision) || 0) : 0;
      } catch (_) {}
    }
    return 0;
  }

  function isScopeEnabled(scope, customIsEnabled, customRenderer) {
    if (typeof customIsEnabled === 'function') {
      try { return customIsEnabled(scope) === true; } catch (_) { return false; }
    }
    var rnd = getRendererMod(customRenderer);
    if (rnd && typeof rnd.isScopeRenderEnabled === 'function') {
      try { return rnd.isScopeRenderEnabled(scope) === true; } catch (_) { return false; }
    }
    return false;
  }

  // ===== 提取并校验工具生成的动态 XML 组件根标签（绝不对普通/无法验证的自定义正则作猜测等待） =====
  function parseVerifiedDynamicTagsFromRules(rules, scope) {
    var tools = getToolsMod();
    if (!tools || !Array.isArray(rules) || rules.length === 0) return [];
    var tags = [];
    var seen = Object.create(null);

    for (var i = 0; i < rules.length; i++) {
      var rule = rules[i];
      if (!rule || rule.enabled !== true || rule.deleted) continue;
      if (rule.scope && rule.scope !== scope) continue;
      if (rule.mode !== 'tool' || rule.category !== 'component') continue;
      var tOpts = rule.toolOptions && typeof rule.toolOptions === 'object' ? rule.toolOptions : null;
      if (!tOpts || String(tOpts.componentType || '').toLowerCase() !== 'dynamic') continue;
      if (typeof rule.target !== 'string' || !rule.target.trim()) continue;
      if (typeof rule.pattern !== 'string' || !rule.pattern) continue;

      var parsed = typeof tools.parseXmlComponentTarget === 'function'
        ? tools.parseXmlComponentTarget(rule.target)
        : null;
      if (!parsed || !parsed.ok || !parsed.rootTag) continue;

      var regenerated = null;
      try {
        regenerated = tools.generateRegexFromTool({
          category: 'component',
          target: rule.target,
          options: Object.assign({}, tOpts, { flags: rule.flags || 'g' })
        });
      } catch (_) {
        regenerated = null;
      }
      if (!regenerated || !regenerated.ok || regenerated.pattern !== rule.pattern) {
        continue;
      }

      var lowerTag = String(parsed.rootTag).trim().toLowerCase();
      if (lowerTag && !seen[lowerTag]) {
        seen[lowerTag] = true;
        tags.push(lowerTag);
      }
    }
    return tags;
  }

  function extractVerifiedPendingComponentTags(scope, forceRefresh) {
    var cleanScope = normalizeStrictScope(scope);
    if (!cleanScope) return Promise.resolve([]);
    var cache = verifiedTagCacheByScope[cleanScope];
    var curEpoch = getEffectiveRuleEpoch(cleanScope);

    if (!forceRefresh && cache.epoch === curEpoch && Array.isArray(cache.tags)) {
      return Promise.resolve(cache.tags.slice());
    }

    var svc = getRegexService();
    if (!svc || typeof svc.listRegexRules !== 'function') {
      cache.epoch = curEpoch;
      cache.tags = [];
      return Promise.resolve([]);
    }

    try {
      var listOrPromise = svc.listRegexRules(cleanScope);
      if (listOrPromise && typeof listOrPromise.then === 'function') {
        if (!forceRefresh && cache.pendingPromise) {
          return cache.pendingPromise;
        }
        cache.pendingPromise = listOrPromise.then(function(rules) {
          var latestEpoch = getEffectiveRuleEpoch(cleanScope);
          var parsedTags = parseVerifiedDynamicTagsFromRules(rules, cleanScope);
          cache.epoch = latestEpoch;
          cache.tags = parsedTags;
          cache.pendingPromise = null;
          return parsedTags.slice();
        }).catch(function() {
          cache.pendingPromise = null;
          return [];
        });
        return cache.pendingPromise;
      }
      var syncTags = parseVerifiedDynamicTagsFromRules(listOrPromise, cleanScope);
      cache.epoch = curEpoch;
      cache.tags = syncTags;
      return Promise.resolve(syncTags.slice());
    } catch (_) {
      return Promise.resolve([]);
    }
  }

  function getCachedVerifiedTagsSync(scope) {
    var cleanScope = normalizeStrictScope(scope);
    if (!cleanScope) return [];
    var cache = verifiedTagCacheByScope[cleanScope];
    var curEpoch = getEffectiveRuleEpoch(cleanScope);
    if (cache && cache.epoch === curEpoch && Array.isArray(cache.tags)) {
      return cache.tags.slice();
    }
    // 尝试同步触发一次加载并在异步后更新缓存
    extractVerifiedPendingComponentTags(cleanScope, false);
    return (cache && Array.isArray(cache.tags)) ? cache.tags.slice() : [];
  }

  function resolveController(controllerOrId) {
    if (!controllerOrId) return null;
    if (typeof controllerOrId === 'string') {
      return controllerRegistry[controllerOrId] || null;
    }
    if (typeof controllerOrId === 'object' && controllerOrId._internalId) {
      return controllerRegistry[controllerOrId._internalId] || controllerOrId;
    }
    return null;
  }

  // ===== 流式正则受控控制器（单条流式 AI 消息专属实例） =====
  function createStreamingRegexController(options) {
    var opts = options && typeof options === 'object' ? options : {};
    var cleanScope = normalizeStrictScope(opts.scope);
    var contextId = String(opts.contextId || 'default_stream_ctx').trim() || 'default_stream_ctx';
    var ctxEntry = getOrCreateContextEntry(contextId);
    var contextToken = ctxEntry.token;
    var conversationId = String(opts.conversationId || opts.chatId || opts.storyId || '').trim();
    var messageId = String(opts.messageId || '').trim();
    var messageRevision = opts.messageRevision != null ? String(opts.messageRevision) : '';
    var renderController = opts.renderController || null;

    var minIntervalMs = clampNumber(opts.minIntervalMs, 300, 800, DEFAULT_STREAM_CONFIG.minIntervalMs);
    var maxIntervalMs = clampNumber(opts.maxIntervalMs, minIntervalMs, 800, DEFAULT_STREAM_CONFIG.maxIntervalMs);
    var maxConsecutiveFailures = clampNumber(opts.maxConsecutiveFailures, 1, 10, DEFAULT_STREAM_CONFIG.maxConsecutiveFailures);

    var customEngine = opts.engine || null;
    var customPipeline = opts.pipeline || null;
    var customRenderer = opts.renderer || null;
    var customIsEnabled = typeof opts.isRenderEnabled === 'function' ? opts.isRenderEnabled : null;
    var onRenderStateChange = typeof opts.onStateChange === 'function' ? opts.onStateChange : null;

    controllerSeq += 1;
    var controllerId = 'src_' + controllerSeq;

    var state = cleanScope ? STREAM_STATES.IDLE : STREAM_STATES.FALLBACK;
    var streamGeneration = 1;
    var snapshotSequence = 0;
    var rawTextSnapshot = typeof opts.initialRawContent === 'string' ? opts.initialRawContent : '';

    var scheduleTimerId = null;
    var tempTaskSeq = 0;
    var lastDispatchAt = 0;
    var lastExecDurationMs = 0;
    var inFlightTask = null; // 严格每条消息同一时刻最多 1 个在途临时正则任务
    var hasDirtyAfterDispatch = false;

    var consecutiveTempFailures = 0;
    var circuitOpen = false;
    var disposed = false;
    var cancelled = false;
    var finalizing = false;
    var finalizePromise = null;
    var ruleDriftedDuringFinalize = false;
    var waitingRuleSyncBeforeFinalize = false;

    var committedRawSnapshot = '';
    var committedDisplayContent = '';
    var committedRuleEpoch = getEffectiveRuleEpoch(cleanScope, customPipeline);
    var committedStyleRevision = getCurrentStyleRevision(cleanScope, customRenderer);
    var hasCommittedTempResult = false;
    var finalPresentation = null;

    var stats = {
      chunkUpdates: 0,
      scheduledCount: 0,
      workerDispatches: 0,
      coalescedSkips: 0,
      staleDiscardedCount: 0,
      finalRunCount: 0,
      styleHotRefreshCount: 0,
      tempErrorCount: 0
    };

    var cleanupFns = [];

    function isOwnerAlive() {
      if (disposed || cancelled || !cleanScope) return false;
      if (!isContextActive(contextId, contextToken)) return false;
      if (renderController && typeof renderController.getState === 'function') {
        try {
          if (renderController.getState().disposed) return false;
        } catch (_) {}
      }
      return true;
    }

    function setState(nextState) {
      if (state === STREAM_STATES.DISPOSED) return;
      state = nextState;
      if (onRenderStateChange) {
        try { onRenderStateChange(getStateSnapshot()); } catch (_) {}
      }
    }

    function clearScheduleTimer() {
      if (scheduleTimerId !== null) {
        clearTimeout(scheduleTimerId);
        scheduleTimerId = null;
      }
    }

    function cancelInFlightTempTask(reason) {
      if (!inFlightTask) return false;
      var task = inFlightTask;
      task.aborted = true;
      task.abortReason = reason || 'cancelled';
      inFlightTask = null;
      var engine = getEngineMod(customEngine);
      if (engine && typeof engine.cancelRegexExecution === 'function' && task.requestId) {
        try { engine.cancelRegexExecution(task.requestId); } catch (_) {}
      }
      return true;
    }

    function computeAdaptiveIntervalMs() {
      var len = rawTextSnapshot.length;
      var extraForLen = len > 4000 ? Math.min(250, Math.floor((len - 4000) / 80)) : 0;
      var extraForDuration = lastExecDurationMs > 40 ? Math.min(300, Math.round(lastExecDurationMs * 3)) : 0;
      var target = minIntervalMs + extraForLen + extraForDuration;
      if (target < minIntervalMs) return minIntervalMs;
      if (target > maxIntervalMs) return maxIntervalMs;
      return target;
    }

    function getVerifiedTagsNow() {
      return getCachedVerifiedTagsSync(cleanScope);
    }

    function renderImmediateStreamingView() {
      if (!isOwnerAlive() || !renderController) return null;
      if (!isScopeEnabled(cleanScope, customIsEnabled, customRenderer)) {
        return null;
      }
      var rnd = getRendererMod(customRenderer);
      var verifiedTags = getVerifiedTagsNow();

      // 若熔断器已触发（连续异常或资源受限），保持安全稳定降级文本输出，直到结束最终执行一次
      if (circuitOpen) {
        if (typeof renderController.renderSafeFallback === 'function') {
          return renderController.renderSafeFallback(rawTextSnapshot, 'STREAM_CIRCUIT_BREAKER_FALLBACK');
        }
        return null;
      }

      if (typeof renderController.renderStreamingSnapshotView !== 'function') {
        if (typeof renderController.renderSafeFallback === 'function') {
          return renderController.renderSafeFallback(rawTextSnapshot, 'STREAM_RENDERER_UNAVAILABLE');
        }
        return null;
      }

      var dispBase = '';
      var tailText = '';

      if (hasCommittedTempResult && rawTextSnapshot.indexOf(committedRawSnapshot) === 0) {
        dispBase = committedDisplayContent;
        tailText = rawTextSnapshot.slice(committedRawSnapshot.length);

        // 若未完成尾部增量本身已开启可确认的待闭合组件（例如新出现 <StatusBar 或 <div），提前转入等待，避免闪烁原始标签
        if (tailText && rnd && typeof rnd.analyzeStreamingContent === 'function') {
          var tailAnalysis = rnd.analyzeStreamingContent(tailText, verifiedTags);
          if (tailAnalysis && tailAnalysis.pendingComponent) {
            dispBase = committedDisplayContent + tailText.slice(0, tailAnalysis.pendingComponent.start);
            var combinedForWait = committedDisplayContent + tailText;
            var resWait = renderController.renderStreamingSnapshotView({
              rawContent: rawTextSnapshot,
              displayContent: combinedForWait,
              streamingTailText: '',
              verifiedPendingTags: verifiedTags
            });
            if (resWait && resWait.waitingComponent) {
              setState(STREAM_STATES.WAITING_COMPONENT);
            }
            return resWait;
          }
        }
      } else {
        // 尚无已提交正则结果前：若尾部已进入已知 HTML 组件或已校验工具标签则显示组件等待，否则仅走安全文本流（绝不预先挂载未校验原始 HTML 组件）
        if (rnd && typeof rnd.analyzeStreamingContent === 'function') {
          var rawAnalysis = rnd.analyzeStreamingContent(rawTextSnapshot, verifiedTags);
          if (rawAnalysis && rawAnalysis.pendingComponent) {
            var resRawWait = renderController.renderStreamingSnapshotView({
              rawContent: rawTextSnapshot,
              displayContent: rawTextSnapshot,
              streamingTailText: '',
              verifiedPendingTags: verifiedTags
            });
            if (resRawWait && resRawWait.waitingComponent) {
              setState(STREAM_STATES.WAITING_COMPONENT);
            }
            return resRawWait;
          }
        }
        dispBase = '';
        tailText = rawTextSnapshot;
      }

      committedStyleRevision = getCurrentStyleRevision(cleanScope, customRenderer);
      var renderRes = renderController.renderStreamingSnapshotView({
        rawContent: rawTextSnapshot,
        displayContent: dispBase,
        streamingTailText: tailText,
        verifiedPendingTags: verifiedTags
      });

      if (renderRes && renderRes.rendered) {
        if (renderRes.waitingComponent) {
          setState(STREAM_STATES.WAITING_COMPONENT);
        } else if (state === STREAM_STATES.WAITING_COMPONENT) {
          setState(scheduleTimerId !== null ? STREAM_STATES.SCHEDULED : STREAM_STATES.STREAMING);
        }
      }
      return renderRes;
    }

    function scheduleTempExecution(forceSoon) {
      if (!isOwnerAlive() || finalizing || cancelled || disposed) return;
      if (circuitOpen) {
        setState(STREAM_STATES.FALLBACK);
        return;
      }
      if (!isScopeEnabled(cleanScope, customIsEnabled, customRenderer)) {
        clearScheduleTimer();
        cancelInFlightTempTask('flag_disabled');
        return;
      }

      var engine = getEngineMod(customEngine);
      if (!engine) {
        setState(STREAM_STATES.FALLBACK);
        return;
      }

      if (scheduleTimerId !== null) {
        stats.coalescedSkips += 1;
        hasDirtyAfterDispatch = true;
        return;
      }

      var targetInterval = computeAdaptiveIntervalMs();
      var elapsedSinceLast = lastDispatchAt > 0 ? (Date.now() - lastDispatchAt) : targetInterval;
      var remaining = forceSoon ? Math.min(50, targetInterval) : Math.max(targetInterval - elapsedSinceLast, lastDispatchAt === 0 ? targetInterval : 0);

      // 若此刻仍有在途任务，强制至少等到间隔后且待当前任务收口再发出下一次合并快照
      if (inFlightTask) {
        hasDirtyAfterDispatch = true;
        remaining = Math.max(remaining, minIntervalMs);
      }

      stats.scheduledCount += 1;
      if (state !== STREAM_STATES.WAITING_COMPONENT && state !== STREAM_STATES.PROCESSING) {
        setState(STREAM_STATES.SCHEDULED);
      }

      scheduleTimerId = setTimeout(function() {
        scheduleTimerId = null;
        dispatchCoalescedTempExecution();
      }, remaining);
    }

    function dispatchCoalescedTempExecution() {
      if (!isOwnerAlive() || finalizing || cancelled || disposed || circuitOpen) return;
      if (!isScopeEnabled(cleanScope, customIsEnabled, customRenderer)) return;

      // 单消息同一时刻严格最多 1 个在途临时任务：若仍在执行，直接标记脏并延后合并
      if (inFlightTask) {
        stats.coalescedSkips += 1;
        hasDirtyAfterDispatch = true;
        scheduleTempExecution(false);
        return;
      }

      var engine = getEngineMod(customEngine);
      if (!engine) {
        setState(STREAM_STATES.FALLBACK);
        return;
      }

      tempTaskSeq += 1;
      var startGen = streamGeneration;
      var startSeq = snapshotSequence;
      var startRuleEpoch = getEffectiveRuleEpoch(cleanScope, customPipeline);
      var snapshotCopy = rawTextSnapshot;
      var reqId = 'stream_' + controllerId + '_g' + startGen + '_s' + startSeq + '_' + tempTaskSeq;

      var task = {
        requestId: reqId,
        streamGeneration: startGen,
        snapshotSequence: startSeq,
        ruleEpoch: startRuleEpoch,
        rawSnapshot: snapshotCopy,
        startedAt: Date.now(),
        aborted: false,
        abortReason: null
      };

      inFlightTask = task;
      hasDirtyAfterDispatch = false;
      lastDispatchAt = task.startedAt;
      stats.workerDispatches += 1;

      if (state !== STREAM_STATES.WAITING_COMPONENT) {
        setState(STREAM_STATES.PROCESSING);
      }

      // 异步刷新最新动态组件工具校验标签缓存，不阻塞当前临时执行
      extractVerifiedPendingComponentTags(cleanScope, false);

      Promise.resolve().then(function() {
        return engine.executeRegexPipeline({
          scope: cleanScope,
          input: snapshotCopy,
          context: Object.freeze({
            source: 'streaming_temp_presentation',
            scope: cleanScope,
            contextId: contextId,
            conversationId: conversationId,
            messageId: messageId,
            messageRevision: messageRevision,
            streamGeneration: startGen,
            snapshotSequence: startSeq
          }),
          limits: opts.limits,
          requestId: reqId
        });
      }).then(function(res) {
        var duration = Date.now() - task.startedAt;
        lastExecDurationMs = duration;

        if (inFlightTask === task) {
          inFlightTask = null;
        }

        // 1. 生命周期 / 取消 / 最终收口 / 代次一致性严格守卫
        if (
          task.aborted ||
          !isOwnerAlive() ||
          finalizing ||
          cancelled ||
          disposed ||
          task.streamGeneration !== streamGeneration
        ) {
          stats.staleDiscardedCount += 1;
          return;
        }

        // 2. 若 ruleEpoch 在执行中途发生变更，立即作废本次陈旧结果并重新合并调度
        var latestEpoch = getEffectiveRuleEpoch(cleanScope, customPipeline);
        if (latestEpoch !== task.ruleEpoch) {
          stats.staleDiscardedCount += 1;
          scheduleTempExecution(true);
          return;
        }

        // 3. 若当前原文已不再以 task.rawSnapshot 为前缀（例如凝练重写或编辑重置），拒绝回写陈旧正文
        if (rawTextSnapshot.indexOf(task.rawSnapshot) !== 0) {
          stats.staleDiscardedCount += 1;
          scheduleTempExecution(true);
          return;
        }

        var r = res && typeof res === 'object' ? res : {};
        var st = String(r.status || 'error');

        if (st === 'cancelled') {
          stats.staleDiscardedCount += 1;
          return;
        }

        var isHealthy = (st === 'success' || st === 'partial_success' || st === 'no_rules' || st === 'no_match') && typeof r.output === 'string';
        if (!isHealthy) {
          consecutiveTempFailures += 1;
          stats.tempErrorCount += 1;
          if (consecutiveTempFailures >= maxConsecutiveFailures) {
            circuitOpen = true;
            clearScheduleTimer();
            setState(STREAM_STATES.FALLBACK);
            renderImmediateStreamingView();
            return;
          }
          // 单次临时失败：安全跳过本次展示覆盖并继续，不阻断流式文本输出
          if (hasDirtyAfterDispatch || task.snapshotSequence < snapshotSequence) {
            scheduleTempExecution(false);
          } else {
            setState(STREAM_STATES.STREAMING);
          }
          return;
        }

        consecutiveTempFailures = 0;
        committedRawSnapshot = task.rawSnapshot;
        committedDisplayContent = r.output; // 允许合法空字符串 ""
        committedRuleEpoch = task.ruleEpoch;
        hasCommittedTempResult = true;

        renderImmediateStreamingView();

        if (hasDirtyAfterDispatch || task.snapshotSequence < snapshotSequence) {
          scheduleTempExecution(false);
        } else if (state !== STREAM_STATES.WAITING_COMPONENT) {
          setState(STREAM_STATES.STREAMING);
        }
      }).catch(function() {
        if (inFlightTask === task) {
          inFlightTask = null;
        }
        if (task.aborted || !isOwnerAlive() || finalizing || cancelled || disposed) {
          return;
        }
        consecutiveTempFailures += 1;
        stats.tempErrorCount += 1;
        if (consecutiveTempFailures >= maxConsecutiveFailures) {
          circuitOpen = true;
          clearScheduleTimer();
          setState(STREAM_STATES.FALLBACK);
          renderImmediateStreamingView();
          return;
        }
        if (hasDirtyAfterDispatch || task.snapshotSequence < snapshotSequence) {
          scheduleTempExecution(false);
        }
      });
    }

    // ===== 外部写入流式原文快照（严格区分累计 fullText 与增量 delta，绝不双倍拼接，绝不污染原文） =====
    function updateSnapshot(payload, rawOpt) {
      if (!isOwnerAlive() || finalizing || cancelled || disposed) {
        return { accepted: false, reason: state };
      }

      var nextRaw = rawTextSnapshot;
      if (typeof payload === 'string') {
        if (rawOpt && rawOpt.isDelta === true) {
          nextRaw = rawTextSnapshot + payload;
        } else {
          // 默认将字符串按累计 fullText 语义覆盖，杜绝双倍拼接
          nextRaw = payload;
        }
      } else if (payload && typeof payload === 'object') {
        if (typeof payload.fullText === 'string') {
          nextRaw = payload.fullText;
        } else if (typeof payload.content === 'string') {
          nextRaw = payload.content;
        } else if (typeof payload.rawContent === 'string') {
          nextRaw = payload.rawContent;
        } else if (typeof payload.delta === 'string') {
          nextRaw = rawTextSnapshot + payload.delta;
        }
        if (payload.messageRevision != null) {
          messageRevision = String(payload.messageRevision);
        }
      }

      var changed = nextRaw !== rawTextSnapshot;
      rawTextSnapshot = nextRaw;
      snapshotSequence += 1;
      stats.chunkUpdates += 1;
      hasDirtyAfterDispatch = true;

      if (state === STREAM_STATES.IDLE) {
        setState(STREAM_STATES.STREAMING);
      }

      // 立即更新非阻塞尾随文本或组件等待视图（若未到 300ms Worker 节点，用户仍能平滑阅读新词）
      if (changed || stats.chunkUpdates === 1) {
        renderImmediateStreamingView();
        scheduleTempExecution(false);
      }

      return {
        accepted: true,
        snapshotSequence: snapshotSequence,
        rawLength: rawTextSnapshot.length,
        state: state
      };
    }

    // ===== 流式结束 / 中断收口：取消全部临时任务与定时器，基于最终完整原文执行唯一正式收敛 =====
    function finalizePresentation(finalOpts) {
      if (disposed || cancelled) {
        return Promise.resolve({
          ok: false,
          status: state,
          reason: state === STREAM_STATES.DISPOSED ? 'CONTROLLER_DISPOSED' : 'CANCELLED',
          rawContent: rawTextSnapshot
        });
      }

      if (finalizePromise) {
        return finalizePromise;
      }

      var fOpts = finalOpts && typeof finalOpts === 'object' ? finalOpts : {};
      if (typeof fOpts.finalRawContent === 'string') {
        rawTextSnapshot = fOpts.finalRawContent;
      } else if (typeof fOpts.rawContent === 'string') {
        rawTextSnapshot = fOpts.rawContent;
      }
      if (fOpts.messageRevision != null) {
        messageRevision = String(fOpts.messageRevision);
      }

      var finalRaw = rawTextSnapshot;
      var isInterrupted = !!(fOpts.interrupted || fOpts.aborted || fOpts.error);

      finalizing = true;
      streamGeneration += 1;
      clearScheduleTimer();
      cancelInFlightTempTask(isInterrupted ? 'interrupted_finalize' : 'finalizing');
      setState(STREAM_STATES.FINALIZING);

      if (!cleanScope || !isContextActive(contextId, contextToken)) {
        finalizing = false;
        setState(STREAM_STATES.CANCELLED);
        cleanupBindings();
        return Promise.resolve({
          ok: false,
          status: 'cancelled',
          reason: !cleanScope ? 'INVALID_SCOPE' : 'CONTEXT_DISPOSED',
          rawContent: finalRaw
        });
      }

      if (!isScopeEnabled(cleanScope, customIsEnabled, customRenderer)) {
        finalizing = false;
        setState(isInterrupted ? STREAM_STATES.INTERRUPTED : STREAM_STATES.COMPLETED);
        cleanupBindings();
        return Promise.resolve({
          ok: true,
          status: state,
          bypassed: true,
          rawContent: finalRaw
        });
      }

      function executeAuthoritativeFinalOnce(attemptNum) {
        if (disposed || cancelled || !isContextActive(contextId, contextToken)) {
          return Promise.resolve({
            ok: false,
            status: 'cancelled',
            reason: 'ABORTED_BEFORE_FINAL_RENDER',
            rawContent: finalRaw
          });
        }

        ruleDriftedDuringFinalize = false;
        var useCustomEngineOnly = !!(customEngine && !customPipeline);
        var pipe = useCustomEngineOnly ? null : getPipelineMod(customPipeline);
        var engine = getEngineMod(customEngine);
        var finalEpoch = getEffectiveRuleEpoch(cleanScope, customPipeline);
        stats.finalRunCount += 1;

        var execPromise;
        if (pipe) {
          execPromise = pipe.prepareMessagePresentation({
            scope: cleanScope,
            contextId: contextId,
            conversationId: conversationId,
            messageId: messageId,
            messageRevision: messageRevision || ('final_' + finalRaw.length),
            rawContent: finalRaw,
            role: opts.role || 'assistant',
            messageType: opts.messageType || 'text',
            isStreaming: false,
            limits: opts.limits,
            requestId: 'final_' + controllerId + '_' + stats.finalRunCount + '_a' + attemptNum
          });
        } else if (engine) {
          var fallbackReqId = 'final_eng_' + controllerId + '_' + stats.finalRunCount;
          execPromise = engine.executeRegexPipeline({
            scope: cleanScope,
            input: finalRaw,
            context: Object.freeze({
              source: 'streaming_final_fallback',
              scope: cleanScope,
              contextId: contextId,
              conversationId: conversationId,
              messageId: messageId
            }),
            limits: opts.limits,
            requestId: fallbackReqId
          }).then(function(res) {
            var okRes = res && typeof res === 'object' ? res : {};
            var isOk = (okRes.status === 'success' || okRes.status === 'partial_success' || okRes.status === 'no_rules' || okRes.status === 'no_match') && typeof okRes.output === 'string';
            return Object.freeze({
              scope: cleanScope,
              contextId: contextId,
              conversationId: conversationId,
              messageId: messageId,
              messageRevision: messageRevision || ('final_' + finalRaw.length),
              requestId: fallbackReqId,
              rawContent: finalRaw,
              displayContent: isOk ? okRes.output : finalRaw,
              status: isOk ? 'ready' : 'fallback',
              isFallback: !isOk,
              fallbackReason: isOk ? null : (okRes.status || 'ENGINE_FALLBACK'),
              ruleEpoch: finalEpoch,
              stale: false,
              regexResult: okRes.summary || {}
            });
          });
        } else {
          if (renderController && typeof renderController.renderSafeFallback === 'function') {
            renderController.renderSafeFallback(finalRaw, 'ENGINE_AND_PIPELINE_UNAVAILABLE');
          }
          setState(STREAM_STATES.FALLBACK);
          cleanupBindings();
          return Promise.resolve({
            ok: true,
            status: 'fallback',
            rawContent: finalRaw,
            displayContent: finalRaw,
            fallbackReason: 'ENGINE_AND_PIPELINE_UNAVAILABLE'
          });
        }

        return execPromise.then(function(presentation) {
          if (disposed || cancelled || !isContextActive(contextId, contextToken)) {
            return {
              ok: false,
              status: 'cancelled',
              reason: 'DISPOSED_DURING_FINAL',
              rawContent: finalRaw
            };
          }

          var curEpoch = getEffectiveRuleEpoch(cleanScope, customPipeline);
          if ((ruleDriftedDuringFinalize || curEpoch !== finalEpoch) && attemptNum < 2) {
            return executeAuthoritativeFinalOnce(attemptNum + 1);
          }

          finalPresentation = presentation;
          var renderRes = null;
          if (renderController && typeof renderController.renderMessagePresentation === 'function') {
            // 中断收口且展示结构存在未闭合异常块时，由 renderMessagePresentation 自动安全降级并清空等待占位
            renderRes = renderController.renderMessagePresentation(presentation);
          }

          var renderRejected = !!(renderRes && renderRes.rendered === false);
          var finalStatus = isInterrupted
            ? STREAM_STATES.INTERRUPTED
            : (presentation && presentation.isFallback ? STREAM_STATES.FALLBACK : STREAM_STATES.COMPLETED);
          setState(finalStatus);
          cleanupBindings();

          return {
            ok: !renderRejected,
            status: renderRejected ? 'render_rejected' : finalStatus,
            reason: renderRejected ? (renderRes.reason || 'RENDER_REJECTED') : undefined,
            rawContent: finalRaw,
            displayContent: presentation ? presentation.displayContent : finalRaw,
            presentation: presentation,
            renderResult: renderRes,
            waitingComponent: false
          };
        }).catch(function(err) {
          if (!disposed && !cancelled && renderController && typeof renderController.renderSafeFallback === 'function') {
            renderController.renderSafeFallback(finalRaw, 'FINAL_EXCEPTION');
          }
          var errStatus = isInterrupted ? STREAM_STATES.INTERRUPTED : STREAM_STATES.FALLBACK;
          setState(errStatus);
          cleanupBindings();
          return {
            ok: false,
            status: errStatus,
            rawContent: finalRaw,
            displayContent: finalRaw,
            error: err
          };
        });
      }

      finalizePromise = executeAuthoritativeFinalOnce(1).then(function(res) {
        finalizing = false;
        return res;
      });
      return finalizePromise;
    }

    function refreshStyleOnly(targetRevision) {
      if (!isOwnerAlive() || cancelled || disposed) return false;
      if (!isScopeEnabled(cleanScope, customIsEnabled, customRenderer)) return false;
      if (!renderController) return false;

      stats.styleHotRefreshCount += 1;
      committedStyleRevision = targetRevision != null ? Number(targetRevision) || 0 : getCurrentStyleRevision(cleanScope, customRenderer);

      if ((state === STREAM_STATES.COMPLETED || state === STREAM_STATES.INTERRUPTED || state === STREAM_STATES.FALLBACK) && finalPresentation && typeof renderController.renderMessagePresentation === 'function') {
        var pipe = getPipelineMod(customPipeline);
        if (!pipe || (typeof pipe.isPresentationValid === 'function' && pipe.isPresentationValid(finalPresentation))) {
          renderController.renderMessagePresentation(finalPresentation);
          return true;
        }
      }

      if (!finalizing) {
        renderImmediateStreamingView();
        return true;
      }
      return false;
    }

    function handleRuleChangeEvent(evt) {
      if (!evt || typeof evt !== 'object') return;
      if (normalizeStrictScope(evt.scope) !== cleanScope) return;
      if (!evt.affectsExecution) return;
      if (!isOwnerAlive() || cancelled || disposed) return;

      extractVerifiedPendingComponentTags(cleanScope, true);

      if (finalizing) {
        ruleDriftedDuringFinalize = true;
        return;
      }

      if (state === STREAM_STATES.COMPLETED || state === STREAM_STATES.INTERRUPTED) {
        return;
      }

      // 取消旧规则代次的在途临时任务，防止陈旧结果覆盖新规则
      cancelInFlightTempTask('rule_epoch_changed');
      clearScheduleTimer();
      consecutiveTempFailures = 0;
      circuitOpen = false;
      hasDirtyAfterDispatch = true;
      if (rawTextSnapshot) {
        scheduleTempExecution(true);
      }
    }

    function handleGlobalCssChangeEvent(evt) {
      if (!evt || typeof evt !== 'object') return;
      if (normalizeStrictScope(evt.scope) !== cleanScope) return;
      if (!isOwnerAlive() || cancelled || disposed) return;
      refreshStyleOnly(evt.revision);
    }

    function attachSubscriptions() {
      var svc = getRegexService();
      if (svc && typeof svc.onRegexRulesChanged === 'function') {
        var u1 = svc.onRegexRulesChanged(handleRuleChangeEvent);
        if (typeof u1 === 'function') cleanupFns.push(u1);
      }
      if (svc && typeof svc.onRegexGlobalCssChanged === 'function') {
        var u2 = svc.onRegexGlobalCssChanged(handleGlobalCssChangeEvent);
        if (typeof u2 === 'function') cleanupFns.push(u2);
      }
    }

    function cleanupBindings() {
      clearScheduleTimer();
      cancelInFlightTempTask('cleanup');
      for (var i = 0; i < cleanupFns.length; i++) {
        try { cleanupFns[i](); } catch (_) {}
      }
      cleanupFns = [];
    }

    function cancel(cancelOpts) {
      if (disposed || cancelled) return false;
      var cOpts = cancelOpts && typeof cancelOpts === 'object' ? cancelOpts : {};
      cancelled = true;
      finalizing = false;
      streamGeneration += 1;
      cleanupBindings();

      if (cOpts.clearWaitingUi !== false && renderController && cOpts.restoreRawFallback && typeof renderController.renderSafeFallback === 'function') {
        renderController.renderSafeFallback(rawTextSnapshot, cOpts.reason || 'STREAM_CANCELLED');
      }
      if (cOpts.disposeRenderer && renderController && typeof renderController.disposeMessageRenderer === 'function') {
        try { renderController.disposeMessageRenderer(); } catch (_) {}
      }
      setState(STREAM_STATES.CANCELLED);
      return true;
    }

    function dispose(disposeOpts) {
      if (disposed) return false;
      var dOpts = disposeOpts && typeof disposeOpts === 'object' ? disposeOpts : {};
      disposed = true;
      cancelled = true;
      finalizing = false;
      streamGeneration += 1;
      cleanupBindings();
      if (dOpts.disposeRenderer !== false && opts.ownsRenderController && renderController && typeof renderController.disposeMessageRenderer === 'function') {
        try { renderController.disposeMessageRenderer(); } catch (_) {}
      }
      setState(STREAM_STATES.DISPOSED);
      delete controllerRegistry[controllerId];
      return true;
    }

    function getStateSnapshot() {
      return Object.freeze({
        controllerId: controllerId,
        scope: cleanScope || null,
        contextId: contextId,
        contextToken: contextToken,
        conversationId: conversationId,
        messageId: messageId,
        messageRevision: messageRevision,
        streamGeneration: streamGeneration,
        snapshotSequence: snapshotSequence,
        state: state,
        disposed: disposed,
        cancelled: cancelled,
        finalizing: finalizing,
        circuitOpen: circuitOpen,
        consecutiveTempFailures: consecutiveTempFailures,
        hasInFlightTask: !!inFlightTask,
        hasScheduledTimer: scheduleTimerId !== null,
        rawLength: rawTextSnapshot.length,
        committedRawLength: committedRawSnapshot.length,
        committedDisplayLength: committedDisplayContent.length,
        committedRuleEpoch: committedRuleEpoch,
        committedStyleRevision: committedStyleRevision,
        stats: Object.freeze(Object.assign({}, stats))
      });
    }

    if (cleanScope) {
      attachSubscriptions();
      extractVerifiedPendingComponentTags(cleanScope, false);
    }

    var api = {
      _internalId: controllerId,
      getId: function() { return controllerId; },
      updateSnapshot: updateSnapshot,
      finalizePresentation: finalizePresentation,
      refreshStyleOnly: refreshStyleOnly,
      cancel: cancel,
      dispose: dispose,
      getState: getStateSnapshot,
      getRawContentSnapshot: function() { return rawTextSnapshot; },
      getRenderController: function() { return renderController; },
      getFinalPresentation: function() { return finalPresentation; }
    };

    controllerRegistry[controllerId] = api;
    return api;
  }

  function updateStreamingSnapshot(controllerOrId, payload, rawOpt) {
    var ctrl = resolveController(controllerOrId);
    if (!ctrl || typeof ctrl.updateSnapshot !== 'function') {
      return { accepted: false, reason: 'CONTROLLER_NOT_FOUND' };
    }
    return ctrl.updateSnapshot(payload, rawOpt);
  }

  function finalizeStreamingPresentation(controllerOrId, finalOpts) {
    var ctrl = resolveController(controllerOrId);
    if (!ctrl || typeof ctrl.finalizePresentation !== 'function') {
      return Promise.resolve({
        ok: false,
        status: 'fallback',
        reason: 'CONTROLLER_NOT_FOUND'
      });
    }
    return ctrl.finalizePresentation(finalOpts);
  }

  function cancelStreamingPresentation(controllerOrId, cancelOpts) {
    var ctrl = resolveController(controllerOrId);
    if (!ctrl || typeof ctrl.cancel !== 'function') return false;
    return ctrl.cancel(cancelOpts);
  }

  function disposeStreamingController(controllerOrId, disposeOpts) {
    var ctrl = resolveController(controllerOrId);
    if (!ctrl || typeof ctrl.dispose !== 'function') return false;
    return ctrl.dispose(disposeOpts);
  }

  function disposeStreamingContext(contextId) {
    var cid = String(contextId || 'default_stream_ctx').trim() || 'default_stream_ctx';
    contextTokenSeq += 1;
    contextRegistry[cid] = {
      contextId: cid,
      token: contextTokenSeq,
      disposed: true
    };
    var count = 0;
    var keys = Object.keys(controllerRegistry);
    for (var i = 0; i < keys.length; i++) {
      var ctrl = controllerRegistry[keys[i]];
      if (ctrl) {
        var st = ctrl.getState();
        if (st && st.contextId === cid) {
          if (ctrl.dispose({ disposeRenderer: true })) count += 1;
        }
      }
    }
    return count;
  }

  function cancelStreamingConversation(scope, conversationId, contextId) {
    var cleanScope = normalizeStrictScope(scope);
    var conv = String(conversationId || '').trim();
    var ctx = contextId != null ? String(contextId).trim() : '';
    if (!cleanScope || !conv) return 0;

    var count = 0;
    var keys = Object.keys(controllerRegistry);
    for (var i = 0; i < keys.length; i++) {
      var ctrl = controllerRegistry[keys[i]];
      if (!ctrl) continue;
      var st = ctrl.getState();
      if (
        st &&
        st.scope === cleanScope &&
        st.conversationId === conv &&
        (!ctx || st.contextId === ctx)
      ) {
        if (ctrl.cancel({ disposeRenderer: false })) count += 1;
      }
    }
    return count;
  }

  function getController(controllerOrId) {
    return resolveController(controllerOrId);
  }

  function getControllerState(controllerOrId) {
    var ctrl = resolveController(controllerOrId);
    return ctrl ? ctrl.getState() : null;
  }

  function getRuntimeStateSnapshot() {
    var ids = Object.keys(controllerRegistry);
    var activeCount = 0;
    var pendingTimers = 0;
    var inFlightCount = 0;
    for (var i = 0; i < ids.length; i++) {
      var ctrl = controllerRegistry[ids[i]];
      if (!ctrl) continue;
      var st = ctrl.getState();
      if (st && !st.disposed && !st.cancelled && st.state !== STREAM_STATES.COMPLETED && st.state !== STREAM_STATES.INTERRUPTED) {
        activeCount += 1;
      }
      if (st && st.hasScheduledTimer) pendingTimers += 1;
      if (st && st.hasInFlightTask) inFlightCount += 1;
    }
    return Object.freeze({
      version: STREAM_MODULE_VERSION,
      registeredControllers: ids.length,
      activeControllers: activeCount,
      pendingTimers: pendingTimers,
      inFlightTasks: inFlightCount
    });
  }

  global.AiWorkspaceRegexStream = {
    STREAM_MODULE_VERSION: STREAM_MODULE_VERSION,
    STREAM_STATES: STREAM_STATES,
    DEFAULT_STREAM_CONFIG: DEFAULT_STREAM_CONFIG,
    createStreamingRegexController: createStreamingRegexController,
    updateStreamingSnapshot: updateStreamingSnapshot,
    finalizeStreamingPresentation: finalizeStreamingPresentation,
    cancelStreamingPresentation: cancelStreamingPresentation,
    disposeStreamingController: disposeStreamingController,
    disposeStreamingContext: disposeStreamingContext,
    cancelStreamingConversation: cancelStreamingConversation,
    extractVerifiedPendingComponentTags: extractVerifiedPendingComponentTags,
    getController: getController,
    getControllerState: getControllerState,
    getRuntimeStateSnapshot: getRuntimeStateSnapshot
  };
})(typeof window !== 'undefined' ? window : globalThis);
