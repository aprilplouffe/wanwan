// ai-workspace-regex-engine.js — 知屿/织梦公共正则执行引擎与规则调度模块（第 10.1 阶段）
(function(global) {
  'use strict';

  var DEFAULT_LIMITS = Object.freeze({
    maxRules: 100,
    maxPatternLen: 16384,
    maxReplacementLen: 65536,
    maxInputLen: 102400,
    maxOutputLen: 524288,
    maxTotalGeneratedLen: 1048576,
    maxExecIter: 20000,
    ruleTimeoutMs: 1000,
    taskTimeoutMs: 3000
  });

  var HARD_CEILINGS = Object.freeze({
    maxRules: 100,
    maxPatternLen: 16384,
    maxReplacementLen: 65536,
    maxInputLen: 102400,
    maxOutputLen: 524288,
    maxTotalGeneratedLen: 1048576,
    maxExecIter: 20000,
    ruleTimeoutMs: 1000,
    taskTimeoutMs: 3000,
    maxConcurrentTasks: 4,
    maxQueueSize: 20
  });

  var WORKER_URL = 'js/ai-workspace-regex-worker.js';

  var requestSeq = 0;
  var snapshotSeq = 0;
  var activeTaskCount = 0;
  var pendingQueue = [];
  var tasksById = Object.create(null);

  function createRequestId() {
    requestSeq += 1;
    return 'rxeng_' + Date.now() + '_' + requestSeq;
  }

  function createSnapshotId() {
    snapshotSeq += 1;
    return 'rxsnap_' + Date.now() + '_' + snapshotSeq;
  }

  function isValidScope(scope) {
    return scope === 'zhiyu' || scope === 'dream';
  }

  function normalizeStrictScope(scope) {
    if (typeof scope !== 'string') return '';
    var clean = scope.trim();
    return isValidScope(clean) ? clean : '';
  }

  function createScopeError(scope) {
    var err = new Error('非法的正则执行作用域: ' + String(scope));
    err.code = 'INVALID_SCOPE';
    return err;
  }

  function clampIntLimit(rawVal, defaultVal, minVal, maxVal) {
    if (rawVal === undefined || rawVal === null || rawVal === '') return defaultVal;
    var num = Number(rawVal);
    if (!Number.isFinite(num) || num <= 0) return defaultVal;
    var floored = Math.floor(num);
    if (floored < minVal) return minVal;
    if (floored > maxVal) return maxVal;
    return floored;
  }

  function resolveEffectiveLimits(callerLimits) {
    var lim = callerLimits && typeof callerLimits === 'object' ? callerLimits : {};
    var maxOutputLen = clampIntLimit(lim.maxOutputLen, DEFAULT_LIMITS.maxOutputLen, 64, HARD_CEILINGS.maxOutputLen);
    return {
      maxRules: clampIntLimit(lim.maxRules, DEFAULT_LIMITS.maxRules, 1, HARD_CEILINGS.maxRules),
      maxPatternLen: clampIntLimit(lim.maxPatternLen, DEFAULT_LIMITS.maxPatternLen, 16, HARD_CEILINGS.maxPatternLen),
      maxReplacementLen: clampIntLimit(lim.maxReplacementLen, DEFAULT_LIMITS.maxReplacementLen, 64, HARD_CEILINGS.maxReplacementLen),
      maxInputLen: clampIntLimit(lim.maxInputLen, DEFAULT_LIMITS.maxInputLen, 16, HARD_CEILINGS.maxInputLen),
      maxOutputLen: maxOutputLen,
      maxTotalGeneratedLen: clampIntLimit(lim.maxTotalGeneratedLen, DEFAULT_LIMITS.maxTotalGeneratedLen, 64, HARD_CEILINGS.maxTotalGeneratedLen),
      maxExecIter: clampIntLimit(lim.maxExecIter, DEFAULT_LIMITS.maxExecIter, 10, HARD_CEILINGS.maxExecIter),
      ruleTimeoutMs: clampIntLimit(lim.ruleTimeoutMs, DEFAULT_LIMITS.ruleTimeoutMs, 10, HARD_CEILINGS.ruleTimeoutMs),
      taskTimeoutMs: clampIntLimit(lim.taskTimeoutMs, DEFAULT_LIMITS.taskTimeoutMs, 20, HARD_CEILINGS.taskTimeoutMs),
      isolateRuleFailure: lim.isolateRuleFailure !== false
    };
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

  function validateFlagsLocal(flags) {
    var flg = typeof flags === 'string' ? flags : '';
    var validChars = 'gimsuydv';
    var seen = Object.create(null);
    var hasU = false;
    var hasV = false;
    for (var i = 0; i < flg.length; i++) {
      var ch = flg.charAt(i);
      if (validChars.indexOf(ch) === -1) {
        return { valid: false, error: '包含未知的正则修饰符: ' + ch };
      }
      if (seen[ch]) {
        return { valid: false, error: '正则修饰符不能重复: ' + ch };
      }
      seen[ch] = true;
      if (ch === 'u') hasU = true;
      if (ch === 'v') hasV = true;
    }
    if (hasU && hasV) {
      return { valid: false, error: '修饰符 u 和 v 不能同时启用' };
    }
    return { valid: true, error: null };
  }

  function validateSyntaxWithoutExec(pattern, flags) {
    if (typeof pattern !== 'string' || !pattern) {
      return { valid: false, error: '正则表达式不能为空' };
    }
    var flagStr = typeof flags === 'string' ? flags : '';
    if (global.AiWorkspaceRegex && typeof global.AiWorkspaceRegex.validateRegexPattern === 'function') {
      return global.AiWorkspaceRegex.validateRegexPattern(pattern, flagStr);
    }
    if (typeof global.validateRegexPattern === 'function') {
      return global.validateRegexPattern(pattern, flagStr);
    }
    var flagRes = validateFlagsLocal(flagStr);
    if (!flagRes.valid) return flagRes;
    try {
      new RegExp(pattern, flagStr);
      return { valid: true, error: null };
    } catch (err) {
      return { valid: false, error: String((err && err.message) || '正则表达式语法错误') };
    }
  }

  function toImmutableSnapshotRule(raw, cleanScope, fallbackIndex) {
    var id = raw && typeof raw.id === 'string' ? raw.id.trim() : '';
    var orderNum = raw && Number.isFinite(Number(raw.order)) ? Number(raw.order) : fallbackIndex;
    return Object.freeze({
      scope: cleanScope,
      ruleId: id,
      name: raw && raw.name != null ? String(raw.name) : '',
      pattern: raw && typeof raw.pattern === 'string' ? raw.pattern : '',
      flags: raw && typeof raw.flags === 'string' ? raw.flags : '',
      replacement: raw && typeof raw.replacement === 'string' ? raw.replacement : '',
      enabled: true,
      order: orderNum,
      updatedAt: raw && raw.updatedAt != null ? String(raw.updatedAt) : ''
    });
  }

  function isOfficialExecutableRule(raw, cleanScope) {
    if (!raw || typeof raw !== 'object') return false;
    var rawScope = typeof raw.scope === 'string' ? raw.scope.trim() : '';
    if (rawScope !== cleanScope) return false;
    if (raw.enabled !== true) return false;
    var rid = typeof raw.id === 'string' ? raw.id.trim() : '';
    if (!rid) return false;
    if (typeof raw.pattern !== 'string' || raw.pattern.length === 0) return false;
    return true;
  }

  // 1. 按作用域读取当前官方已启用规则（保持 listRegexRules 官方排序，不做主次/分类/绑定过滤）
  async function getExecutableRegexRules(scope) {
    var cleanScope = normalizeStrictScope(scope);
    if (!cleanScope) {
      throw createScopeError(scope);
    }
    var service = getRegexService();
    if (!service) {
      var svcErr = new Error('正则存储服务不可用');
      svcErr.code = 'STORAGE_UNAVAILABLE';
      throw svcErr;
    }
    var allRules = await service.listRegexRules(cleanScope);
    if (!Array.isArray(allRules)) return [];

    var result = [];
    for (var i = 0; i < allRules.length; i++) {
      var item = allRules[i];
      if (!isOfficialExecutableRule(item, cleanScope)) continue;
      result.push(toImmutableSnapshotRule(item, cleanScope, i));
    }
    return Object.freeze(result);
  }

  // 2. 创建当次执行前不可变快照（防止执行期间增删改禁导致前后状态混用）
  async function createRegexExecutionSnapshot(scope) {
    var cleanScope = normalizeStrictScope(scope);
    if (!cleanScope) {
      throw createScopeError(scope);
    }
    var service = getRegexService();
    if (!service) {
      var svcErr = new Error('正则存储服务不可用');
      svcErr.code = 'STORAGE_UNAVAILABLE';
      throw svcErr;
    }
    var allRules = await service.listRegexRules(cleanScope);
    var safeList = Array.isArray(allRules) ? allRules : [];
    var snapRules = [];

    for (var i = 0; i < safeList.length; i++) {
      var item = safeList[i];
      if (!isOfficialExecutableRule(item, cleanScope)) continue;
      snapRules.push(toImmutableSnapshotRule(item, cleanScope, i));
    }

    var frozenRules = Object.freeze(snapRules);
    return Object.freeze({
      snapshotVersion: 1,
      snapshotId: createSnapshotId(),
      scope: cleanScope,
      createdAt: new Date().toISOString(),
      totalRules: safeList.length,
      executableCount: frozenRules.length,
      skippedRules: safeList.length - frozenRules.length,
      rules: frozenRules
    });
  }

  function safeTerminateWorker(worker) {
    if (!worker) return;
    try {
      worker.onmessage = null;
      worker.onerror = null;
      worker.terminate();
    } catch (_) {}
  }

  function buildResult(opts) {
    return {
      ok: !!opts.ok,
      requestId: opts.requestId,
      scope: opts.scope || null,
      status: opts.status,
      output: opts.output,
      changed: !!opts.changed,
      summary: {
        totalRules: opts.totalRules || 0,
        attemptedRules: opts.attemptedRules || 0,
        matchedRules: opts.matchedRules || 0,
        failedRules: opts.failedRules || 0,
        skippedRules: opts.skippedRules || 0,
        durationMs: Math.max(0, Number(opts.durationMs) || 0)
      },
      diagnostics: Array.isArray(opts.diagnostics) ? opts.diagnostics : [],
      error: opts.error || null
    };
  }

  function buildDiagnosticEntry(rule, status, patch) {
    var p = patch && typeof patch === 'object' ? patch : {};
    return {
      ruleId: rule.ruleId,
      name: rule.name,
      order: rule.order,
      status: status,
      matched: !!p.matched,
      changed: !!p.changed,
      matchCount: Number(p.matchCount) || 0,
      durationMs: Math.max(0, Number(p.durationMs) || 0),
      errorCode: p.errorCode || null,
      errorMessage: p.errorMessage || null
    };
  }

  function removeFromPendingQueue(requestId) {
    for (var i = 0; i < pendingQueue.length; i++) {
      if (pendingQueue[i].requestId === requestId) {
        pendingQueue.splice(i, 1);
        return true;
      }
    }
    return false;
  }

  function settleTask(taskRecord, resultPayload) {
    if (!taskRecord || taskRecord.settled) return;
    taskRecord.settled = true;

    if (taskRecord.taskTimer) {
      clearTimeout(taskRecord.taskTimer);
      taskRecord.taskTimer = null;
    }
    if (taskRecord.ruleTimer) {
      clearTimeout(taskRecord.ruleTimer);
      taskRecord.ruleTimer = null;
    }
    if (taskRecord.worker) {
      safeTerminateWorker(taskRecord.worker);
      taskRecord.worker = null;
    }

    if (taskRecord.started) {
      activeTaskCount = Math.max(0, activeTaskCount - 1);
    } else {
      removeFromPendingQueue(taskRecord.requestId);
    }
    delete tasksById[taskRecord.requestId];

    try {
      taskRecord.resolve(resultPayload);
    } catch (_) {}

    pumpQueue();
  }

  function executeRuleViaWorker(taskRecord, rule, currentText, stepTimeoutMs, limits, stepIndex) {
    return new Promise(function(resolve) {
      if (taskRecord.settled || taskRecord.cancelled || taskRecord.timedOut) {
        resolve({ aborted: true });
        return;
      }

      if (typeof Worker === 'undefined') {
        resolve({
          systemFailure: 'worker_unavailable',
          error: { code: 'WORKER_NOT_SUPPORTED', message: '当前运行环境不支持 Web Worker，拒绝主线程正则执行' }
        });
        return;
      }

      var worker = taskRecord.worker;
      if (!worker) {
        try {
          worker = new Worker(WORKER_URL);
          taskRecord.worker = worker;
        } catch (err) {
          resolve({
            systemFailure: 'worker_unavailable',
            error: {
              code: 'WORKER_INIT_FAILED',
              message: '无法初始化正则执行 Worker：' + String((err && err.message) || '未知错误')
            }
          });
          return;
        }
      }

      var stepSettled = false;
      var stepRequestId = taskRecord.requestId + '_s' + stepIndex;
      var ruleStartTime = Date.now();

      function finishStep(outcome) {
        if (stepSettled) return;
        stepSettled = true;
        if (taskRecord.ruleTimer) {
          clearTimeout(taskRecord.ruleTimer);
          taskRecord.ruleTimer = null;
        }
        if (taskRecord.worker === worker) {
          worker.onmessage = null;
          worker.onerror = null;
        }
        resolve(outcome);
      }

      taskRecord.ruleTimer = setTimeout(function() {
        if (stepSettled || taskRecord.settled) return;
        // 单规则超时：真实 terminate 当前 Worker，防止主线程与 Worker 继续消耗资源
        if (taskRecord.worker === worker) {
          safeTerminateWorker(worker);
          taskRecord.worker = null;
        } else {
          safeTerminateWorker(worker);
        }
        finishStep({
          ok: false,
          status: 'timeout',
          durationMs: Date.now() - ruleStartTime,
          errorCode: 'RULE_EXECUTION_TIMEOUT',
          errorMessage: '单条正则规则执行超时（超过 ' + stepTimeoutMs + 'ms）'
        });
      }, stepTimeoutMs);

      worker.onmessage = function(e) {
        if (stepSettled || taskRecord.settled || taskRecord.cancelled || taskRecord.timedOut) return;
        var res = e && e.data && typeof e.data === 'object' ? e.data : {};
        if (res.requestId && res.requestId !== stepRequestId) {
          return;
        }
        var elapsed = Number.isFinite(Number(res.durationMs)) ? Number(res.durationMs) : (Date.now() - ruleStartTime);
        if (res.ok === false || res.status === 'error') {
          var errObj = res.error && typeof res.error === 'object' ? res.error : {};
          finishStep({
            ok: false,
            status: 'failed',
            durationMs: elapsed,
            errorCode: errObj.code || 'RULE_EXECUTION_ERROR',
            errorMessage: errObj.message || '单条正则规则执行失败'
          });
          return;
        }
        finishStep({
          ok: true,
          matched: !!res.matched,
          changed: res.output !== undefined ? String(res.output) !== currentText : false,
          matchCount: Number(res.matchCount) || 0,
          output: res.output !== undefined ? String(res.output) : currentText,
          producedReplacementLen: Number(res.producedReplacementLen) || 0,
          durationMs: elapsed
        });
      };

      worker.onerror = function(errEvent) {
        if (stepSettled || taskRecord.settled) return;
        if (taskRecord.worker === worker) {
          safeTerminateWorker(worker);
          taskRecord.worker = null;
        } else {
          safeTerminateWorker(worker);
        }
        finishStep({
          ok: false,
          status: 'failed',
          durationMs: Date.now() - ruleStartTime,
          errorCode: 'WORKER_RUNTIME_ERROR',
          errorMessage: String((errEvent && errEvent.message) || '正则 Worker 运行发生异常')
        });
      };

      try {
        worker.postMessage({
          requestId: stepRequestId,
          mode: 'pipeline',
          collectMatches: false,
          pattern: rule.pattern,
          flags: rule.flags,
          replacement: rule.replacement,
          input: currentText,
          maxPatternLen: limits.maxPatternLen,
          maxReplacementLen: limits.maxReplacementLen,
          maxInputLen: limits.maxInputLen,
          maxOutputLen: limits.maxOutputLen,
          maxExecIter: limits.maxExecIter,
          maxProducedLen: limits.maxOutputLen
        });
      } catch (postErr) {
        if (taskRecord.worker === worker) {
          safeTerminateWorker(worker);
          taskRecord.worker = null;
        } else {
          safeTerminateWorker(worker);
        }
        finishStep({
          ok: false,
          status: 'failed',
          durationMs: Date.now() - ruleStartTime,
          errorCode: 'WORKER_POST_FAILED',
          errorMessage: String((postErr && postErr.message) || '向 Worker 投递执行消息失败')
        });
      }
    });
  }

  async function runScheduledTask(taskRecord) {
    if (taskRecord.settled || taskRecord.cancelled || taskRecord.timedOut) {
      return;
    }

    var cleanScope = taskRecord.scope;
    var input = taskRecord.originalInput;
    var limits = taskRecord.limits;

    var snapshot;
    try {
      snapshot = await createRegexExecutionSnapshot(cleanScope);
    } catch (snapErr) {
      settleTask(taskRecord, buildResult({
        ok: false,
        requestId: taskRecord.requestId,
        scope: cleanScope,
        status: (snapErr && snapErr.code === 'INVALID_SCOPE') ? 'invalid_scope' : 'error',
        output: input,
        changed: false,
        summary: null,
        totalRules: 0,
        durationMs: Date.now() - taskRecord.startTime,
        error: {
          code: (snapErr && snapErr.code) || 'SNAPSHOT_FAILED',
          message: String((snapErr && snapErr.message) || '读取正则规则快照失败')
        }
      }));
      return;
    }

    if (taskRecord.settled || taskRecord.cancelled || taskRecord.timedOut) {
      return;
    }

    var rules = snapshot.rules;
    if (rules.length > limits.maxRules) {
      settleTask(taskRecord, buildResult({
        ok: false,
        requestId: taskRecord.requestId,
        scope: cleanScope,
        status: 'over_limit',
        output: input,
        changed: false,
        totalRules: rules.length,
        skippedRules: rules.length,
        durationMs: Date.now() - taskRecord.startTime,
        diagnostics: [],
        error: {
          code: 'RULE_COUNT_OVER_LIMIT',
          message: '当前启用正则规则数（' + rules.length + '）超过安全上限（' + limits.maxRules + '）'
        }
      }));
      return;
    }

    if (rules.length === 0) {
      settleTask(taskRecord, buildResult({
        ok: true,
        requestId: taskRecord.requestId,
        scope: cleanScope,
        status: 'no_rules',
        output: input,
        changed: false,
        totalRules: snapshot.totalRules,
        attemptedRules: 0,
        matchedRules: 0,
        failedRules: 0,
        skippedRules: snapshot.skippedRules,
        durationMs: Date.now() - taskRecord.startTime,
        diagnostics: [],
        error: null
      }));
      return;
    }

    if (typeof Worker === 'undefined') {
      settleTask(taskRecord, buildResult({
        ok: false,
        requestId: taskRecord.requestId,
        scope: cleanScope,
        status: 'worker_unavailable',
        output: input,
        changed: false,
        totalRules: rules.length,
        attemptedRules: 0,
        matchedRules: 0,
        failedRules: 0,
        skippedRules: rules.length,
        durationMs: Date.now() - taskRecord.startTime,
        diagnostics: [],
        error: {
          code: 'WORKER_NOT_SUPPORTED',
          message: '当前运行环境不支持 Web Worker，正式正则执行引擎已安全拒绝在主线程执行'
        }
      }));
      return;
    }

    var currentText = input;
    var diagnostics = [];
    var attemptedRules = 0;
    var matchedRules = 0;
    var failedRules = 0;
    var skippedRemaining = 0;
    var cumulativeProducedLen = 0;

    for (var i = 0; i < rules.length; i++) {
      if (taskRecord.settled || taskRecord.cancelled || taskRecord.timedOut) {
        return;
      }

      var rule = rules[i];
      var remainingBudgetMs = taskRecord.deadlineMs - Date.now();
      if (remainingBudgetMs <= 0) {
        taskRecord.timedOut = true;
        settleTask(taskRecord, buildResult({
          ok: false,
          requestId: taskRecord.requestId,
          scope: cleanScope,
          status: 'timeout',
          output: input,
          changed: false,
          totalRules: rules.length,
          attemptedRules: attemptedRules,
          matchedRules: matchedRules,
          failedRules: failedRules,
          skippedRules: rules.length - attemptedRules,
          durationMs: Date.now() - taskRecord.startTime,
          diagnostics: diagnostics,
          error: {
            code: 'TASK_EXECUTION_TIMEOUT',
            message: '正则执行总任务超过安全超时预算（' + limits.taskTimeoutMs + 'ms）'
          }
        }));
        return;
      }

      if (rule.scope !== cleanScope) {
        diagnostics.push(buildDiagnosticEntry(rule, 'skipped', {
          errorCode: 'CROSS_SCOPE_BLOCKED',
          errorMessage: '规则作用域与当前执行上下文不一致，已隔离跳过'
        }));
        skippedRemaining += 1;
        continue;
      }

      if (currentText.length > limits.maxInputLen) {
        settleTask(taskRecord, buildResult({
          ok: false,
          requestId: taskRecord.requestId,
          scope: cleanScope,
          status: 'over_limit',
          output: input,
          changed: false,
          totalRules: rules.length,
          attemptedRules: attemptedRules,
          matchedRules: matchedRules,
          failedRules: failedRules,
          skippedRules: rules.length - i,
          durationMs: Date.now() - taskRecord.startTime,
          diagnostics: diagnostics,
          error: {
            code: 'PIPELINE_INTERMEDIATE_OVER_LIMIT',
            message: '多规则串行中间文本长度超过输入上限（' + limits.maxInputLen + ' 字符）'
          }
        }));
        return;
      }

      attemptedRules += 1;

      if (rule.pattern.length > limits.maxPatternLen) {
        failedRules += 1;
        diagnostics.push(buildDiagnosticEntry(rule, 'failed', {
          errorCode: 'PATTERN_TOO_LONG',
          errorMessage: '正则表达式长度超过安全上限（' + limits.maxPatternLen + ' 字符）'
        }));
        if (!limits.isolateRuleFailure) {
          settleTask(taskRecord, buildResult({
            ok: false,
            requestId: taskRecord.requestId,
            scope: cleanScope,
            status: 'error',
            output: input,
            changed: false,
            totalRules: rules.length,
            attemptedRules: attemptedRules,
            matchedRules: matchedRules,
            failedRules: failedRules,
            skippedRules: rules.length - attemptedRules,
            durationMs: Date.now() - taskRecord.startTime,
            diagnostics: diagnostics,
            error: { code: 'PATTERN_TOO_LONG', message: '正则表达式长度超过安全上限' }
          }));
          return;
        }
        continue;
      }

      if (rule.replacement.length > limits.maxReplacementLen) {
        failedRules += 1;
        diagnostics.push(buildDiagnosticEntry(rule, 'failed', {
          errorCode: 'REPLACEMENT_TOO_LONG',
          errorMessage: '替换模板长度超过安全上限（' + limits.maxReplacementLen + ' 字符）'
        }));
        if (!limits.isolateRuleFailure) {
          settleTask(taskRecord, buildResult({
            ok: false,
            requestId: taskRecord.requestId,
            scope: cleanScope,
            status: 'error',
            output: input,
            changed: false,
            totalRules: rules.length,
            attemptedRules: attemptedRules,
            matchedRules: matchedRules,
            failedRules: failedRules,
            skippedRules: rules.length - attemptedRules,
            durationMs: Date.now() - taskRecord.startTime,
            diagnostics: diagnostics,
            error: { code: 'REPLACEMENT_TOO_LONG', message: '替换模板长度超过安全上限' }
          }));
          return;
        }
        continue;
      }

      var syntaxCheck = validateSyntaxWithoutExec(rule.pattern, rule.flags);
      if (!syntaxCheck || !syntaxCheck.valid) {
        failedRules += 1;
        var syntaxErrMsg = (syntaxCheck && syntaxCheck.error) ? String(syntaxCheck.error) : '正则表达式语法错误';
        diagnostics.push(buildDiagnosticEntry(rule, 'failed', {
          errorCode: 'INVALID_REGEX_SYNTAX',
          errorMessage: syntaxErrMsg
        }));
        if (!limits.isolateRuleFailure) {
          settleTask(taskRecord, buildResult({
            ok: false,
            requestId: taskRecord.requestId,
            scope: cleanScope,
            status: 'error',
            output: input,
            changed: false,
            totalRules: rules.length,
            attemptedRules: attemptedRules,
            matchedRules: matchedRules,
            failedRules: failedRules,
            skippedRules: rules.length - attemptedRules,
            durationMs: Date.now() - taskRecord.startTime,
            diagnostics: diagnostics,
            error: { code: 'INVALID_REGEX_SYNTAX', message: syntaxErrMsg }
          }));
          return;
        }
        continue;
      }

      var stepBudget = Math.min(limits.ruleTimeoutMs, remainingBudgetMs);
      var stepOutcome = await executeRuleViaWorker(taskRecord, rule, currentText, stepBudget, limits, i);

      if (taskRecord.settled || taskRecord.cancelled || taskRecord.timedOut || (stepOutcome && stepOutcome.aborted)) {
        return;
      }

      if (stepOutcome && stepOutcome.systemFailure === 'worker_unavailable') {
        settleTask(taskRecord, buildResult({
          ok: false,
          requestId: taskRecord.requestId,
          scope: cleanScope,
          status: 'worker_unavailable',
          output: input,
          changed: false,
          totalRules: rules.length,
          attemptedRules: attemptedRules - 1,
          matchedRules: matchedRules,
          failedRules: failedRules,
          skippedRules: rules.length - i,
          durationMs: Date.now() - taskRecord.startTime,
          diagnostics: diagnostics,
          error: stepOutcome.error
        }));
        return;
      }

      if (!stepOutcome || !stepOutcome.ok) {
        failedRules += 1;
        var diagStatus = stepOutcome && stepOutcome.status === 'timeout' ? 'timeout' : 'failed';
        var errCode = (stepOutcome && stepOutcome.errorCode) || 'RULE_EXECUTION_ERROR';
        var errMsg = (stepOutcome && stepOutcome.errorMessage) || '规则执行失败';
        diagnostics.push(buildDiagnosticEntry(rule, diagStatus, {
          durationMs: stepOutcome ? stepOutcome.durationMs : 0,
          errorCode: errCode,
          errorMessage: errMsg
        }));
        if (!limits.isolateRuleFailure) {
          settleTask(taskRecord, buildResult({
            ok: false,
            requestId: taskRecord.requestId,
            scope: cleanScope,
            status: diagStatus === 'timeout' ? 'timeout' : 'error',
            output: input,
            changed: false,
            totalRules: rules.length,
            attemptedRules: attemptedRules,
            matchedRules: matchedRules,
            failedRules: failedRules,
            skippedRules: rules.length - attemptedRules,
            durationMs: Date.now() - taskRecord.startTime,
            diagnostics: diagnostics,
            error: { code: errCode, message: errMsg }
          }));
          return;
        }
        continue;
      }

      cumulativeProducedLen += Number(stepOutcome.producedReplacementLen) || 0;
      if (cumulativeProducedLen > limits.maxTotalGeneratedLen) {
        settleTask(taskRecord, buildResult({
          ok: false,
          requestId: taskRecord.requestId,
          scope: cleanScope,
          status: 'over_limit',
          output: input,
          changed: false,
          totalRules: rules.length,
          attemptedRules: attemptedRules,
          matchedRules: matchedRules,
          failedRules: failedRules,
          skippedRules: rules.length - attemptedRules,
          durationMs: Date.now() - taskRecord.startTime,
          diagnostics: diagnostics,
          error: {
            code: 'CUMULATIVE_EXPANSION_OVER_LIMIT',
            message: '多规则累计替换生成字符总量超过安全上限（' + limits.maxTotalGeneratedLen + ' 字符）'
          }
        }));
        return;
      }

      currentText = String(stepOutcome.output);
      if (stepOutcome.matched) {
        matchedRules += 1;
      }
      diagnostics.push(buildDiagnosticEntry(rule, stepOutcome.matched ? 'matched' : 'unmatched', {
        matched: stepOutcome.matched,
        changed: stepOutcome.changed,
        matchCount: stepOutcome.matchCount,
        durationMs: stepOutcome.durationMs
      }));
    }

    var finalStatus = 'success';
    if (failedRules > 0) {
      finalStatus = 'partial_success';
    } else if (matchedRules === 0) {
      finalStatus = 'no_match';
    }

    settleTask(taskRecord, buildResult({
      ok: true,
      requestId: taskRecord.requestId,
      scope: cleanScope,
      status: finalStatus,
      output: currentText,
      changed: currentText !== input,
      totalRules: rules.length,
      attemptedRules: attemptedRules,
      matchedRules: matchedRules,
      failedRules: failedRules,
      skippedRules: skippedRemaining,
      durationMs: Date.now() - taskRecord.startTime,
      diagnostics: diagnostics,
      error: null
    }));
  }

  function startTaskExecution(taskRecord) {
    if (taskRecord.settled || taskRecord.cancelled || taskRecord.timedOut) return;
    taskRecord.started = true;
    activeTaskCount += 1;
    runScheduledTask(taskRecord).catch(function(err) {
      settleTask(taskRecord, buildResult({
        ok: false,
        requestId: taskRecord.requestId,
        scope: taskRecord.scope,
        status: 'error',
        output: taskRecord.originalInput,
        changed: false,
        durationMs: Date.now() - taskRecord.startTime,
        error: {
          code: 'PIPELINE_UNEXPECTED_ERROR',
          message: String((err && err.message) || '正则执行流水线发生未捕获异常')
        }
      }));
    });
  }

  function pumpQueue() {
    while (activeTaskCount < HARD_CEILINGS.maxConcurrentTasks && pendingQueue.length > 0) {
      var nextTask = pendingQueue.shift();
      if (!nextTask || nextTask.settled || nextTask.cancelled || nextTask.timedOut) {
        continue;
      }
      startTaskExecution(nextTask);
    }
  }

  // 3. 公共执行入口：多规则顺序串行调度
  function executeRegexPipeline(options) {
    var opts = options && typeof options === 'object' ? options : {};
    var requestId = opts.requestId ? String(opts.requestId) : createRequestId();
    var startTime = Date.now();
    var rawInput = opts.input;
    var safeFallback = typeof rawInput === 'string' ? rawInput : '';

    var cleanScope = normalizeStrictScope(opts.scope);
    if (!cleanScope) {
      return Promise.resolve(buildResult({
        ok: false,
        requestId: requestId,
        scope: null,
        status: 'invalid_scope',
        output: safeFallback,
        changed: false,
        durationMs: Date.now() - startTime,
        error: {
          code: 'INVALID_SCOPE',
          message: '必须显式提供合法作用域 zhiyu 或 dream'
        }
      }));
    }

    if (typeof rawInput !== 'string') {
      return Promise.resolve(buildResult({
        ok: false,
        requestId: requestId,
        scope: cleanScope,
        status: 'error',
        output: '',
        changed: false,
        durationMs: Date.now() - startTime,
        error: {
          code: 'INVALID_INPUT',
          message: '待处理输入 input 必须为字符串'
        }
      }));
    }

    var limits = resolveEffectiveLimits(opts.limits);

    if (rawInput.length > limits.maxInputLen) {
      return Promise.resolve(buildResult({
        ok: false,
        requestId: requestId,
        scope: cleanScope,
        status: 'over_limit',
        output: rawInput,
        changed: false,
        durationMs: Date.now() - startTime,
        error: {
          code: 'INPUT_TOO_LONG',
          message: '输入文本长度（' + rawInput.length + '）超过安全上限（' + limits.maxInputLen + ' 字符）'
        }
      }));
    }

    if (tasksById[requestId]) {
      return Promise.resolve(buildResult({
        ok: false,
        requestId: requestId,
        scope: cleanScope,
        status: 'error',
        output: rawInput,
        changed: false,
        durationMs: Date.now() - startTime,
        error: {
          code: 'DUPLICATE_REQUEST_ID',
          message: '执行请求 ID 重复：' + requestId
        }
      }));
    }

    if (activeTaskCount >= HARD_CEILINGS.maxConcurrentTasks && pendingQueue.length >= HARD_CEILINGS.maxQueueSize) {
      return Promise.resolve(buildResult({
        ok: false,
        requestId: requestId,
        scope: cleanScope,
        status: 'over_limit',
        output: rawInput,
        changed: false,
        durationMs: Date.now() - startTime,
        error: {
          code: 'QUEUE_FULL',
          message: '当前并发执行与等待队列已满，请稍后重试'
        }
      }));
    }

    return new Promise(function(resolve) {
      var taskRecord = {
        requestId: requestId,
        scope: cleanScope,
        originalInput: rawInput,
        limits: limits,
        context: opts.context && typeof opts.context === 'object' ? opts.context : {},
        startTime: startTime,
        deadlineMs: startTime + limits.taskTimeoutMs,
        started: false,
        settled: false,
        cancelled: false,
        timedOut: false,
        worker: null,
        ruleTimer: null,
        taskTimer: null,
        resolve: resolve
      };

      taskRecord.taskTimer = setTimeout(function() {
        if (taskRecord.settled || taskRecord.cancelled) return;
        taskRecord.timedOut = true;
        settleTask(taskRecord, buildResult({
          ok: false,
          requestId: taskRecord.requestId,
          scope: cleanScope,
          status: 'timeout',
          output: rawInput,
          changed: false,
          durationMs: Date.now() - taskRecord.startTime,
          error: {
            code: 'TASK_EXECUTION_TIMEOUT',
            message: '正则执行总任务超时（超过 ' + limits.taskTimeoutMs + 'ms）'
          }
        }));
      }, limits.taskTimeoutMs);

      tasksById[requestId] = taskRecord;

      if (activeTaskCount < HARD_CEILINGS.maxConcurrentTasks) {
        startTaskExecution(taskRecord);
      } else {
        pendingQueue.push(taskRecord);
      }
    });
  }

  // 4. 显式取消执行任务（真正终止活跃 Worker 或清理排队任务）
  function cancelRegexExecution(requestId) {
    var rid = requestId != null ? String(requestId).trim() : '';
    if (!rid) return false;
    var taskRecord = tasksById[rid];
    if (!taskRecord || taskRecord.settled) return false;

    taskRecord.cancelled = true;
    settleTask(taskRecord, buildResult({
      ok: false,
      requestId: rid,
      scope: taskRecord.scope,
      status: 'cancelled',
      output: taskRecord.originalInput,
      changed: false,
      durationMs: Date.now() - taskRecord.startTime,
      error: {
        code: 'CANCELLED',
        message: '正则执行任务已取消'
      }
    }));
    return true;
  }

  function getRuntimeStats() {
    return {
      activeTasks: activeTaskCount,
      pendingTasks: pendingQueue.length,
      defaultLimits: DEFAULT_LIMITS,
      hardCeilings: HARD_CEILINGS
    };
  }

  global.AiWorkspaceRegexEngine = {
    DEFAULT_LIMITS: DEFAULT_LIMITS,
    HARD_CEILINGS: HARD_CEILINGS,
    createRequestId: createRequestId,
    getExecutableRegexRules: getExecutableRegexRules,
    createRegexExecutionSnapshot: createRegexExecutionSnapshot,
    executeRegexPipeline: executeRegexPipeline,
    cancelRegexExecution: cancelRegexExecution,
    getRuntimeStats: getRuntimeStats
  };
})(typeof window !== 'undefined' ? window : globalThis);
