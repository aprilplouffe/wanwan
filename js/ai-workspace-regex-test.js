// ai-workspace-regex-test.js — 知屿/织梦公共正则测试调度与 Worker 安全管理模块
(function(global) {
  'use strict';

  var activeWorkers = {};
  var requestCounter = 0;

  function terminateWorkerInstance(reqId, settleCancelled) {
    var entry = activeWorkers[reqId];
    if (!entry) return;
    delete activeWorkers[reqId];
    try {
      entry.worker.terminate();
      if (entry.timer) {
        clearTimeout(entry.timer);
      }
    } catch (_) {}
    if (settleCancelled && typeof entry.resolve === 'function' && !entry.settled) {
      entry.settled = true;
      entry.resolve({
        requestId: reqId,
        ok: false,
        status: 'cancelled',
        matched: false,
        matchCount: 0,
        matches: [],
        output: entry.input || '',
        durationMs: 0,
        truncated: false,
        error: { code: 'CANCELLED', message: '测试已取消' }
      });
    }
  }

  function cancelRegexTest(requestId) {
    if (requestId && activeWorkers[requestId]) {
      terminateWorkerInstance(requestId, true);
    }
  }

  function runRegexTest(params) {
    var p = params && typeof params === 'object' ? params : {};
    var pattern = String(p.pattern != null ? p.pattern : '');
    var flags = String(p.flags != null ? p.flags : 'g').trim();
    var replacement = String(p.replacement != null ? p.replacement : '');
    var input = String(p.input != null ? p.input : '');
    var timeoutMs = Number(p.timeoutMs) || 1000;
    var reqId = p.requestId ? String(p.requestId) : ('req_' + (++requestCounter) + '_' + Date.now());

    return new Promise(function(resolve) {
      if (!pattern) {
        resolve({
          requestId: reqId,
          ok: false,
          status: 'error',
          matched: false,
          matchCount: 0,
          matches: [],
          output: input,
          durationMs: 0,
          truncated: false,
          error: { code: 'EMPTY_PATTERN', message: '正则表达式不能为空' }
        });
        return;
      }

      if (pattern.length > 16384) {
        resolve({
          requestId: reqId,
          ok: false,
          status: 'error',
          matched: false,
          matchCount: 0,
          matches: [],
          output: input,
          durationMs: 0,
          truncated: false,
          error: { code: 'PATTERN_TOO_LONG', message: '正则表达式长度超过 16 Ki 字符限制' }
        });
        return;
      }

      if (input.length > 102400) {
        resolve({
          requestId: reqId,
          ok: false,
          status: 'error',
          matched: false,
          matchCount: 0,
          matches: [],
          output: input,
          durationMs: 0,
          truncated: false,
          error: { code: 'INPUT_TOO_LONG', message: '测试文本长度超过 100 Ki 字符限制' }
        });
        return;
      }

      if (global.AiWorkspaceRegexTools && typeof global.AiWorkspaceRegexTools.parseRegexCaptures === 'function') {
        var parseRes = global.AiWorkspaceRegexTools.parseRegexCaptures(pattern, flags);
        if (!parseRes.ok) {
          resolve({
            requestId: reqId,
            ok: false,
            status: 'error',
            matched: false,
            matchCount: 0,
            matches: [],
            output: input,
            durationMs: 0,
            truncated: false,
            error: parseRes.error
          });
          return;
        }
      }

      if (typeof Worker === 'undefined') {
        resolve({
          requestId: reqId,
          ok: false,
          status: 'error',
          matched: false,
          matchCount: 0,
          matches: [],
          output: input,
          durationMs: 0,
          truncated: false,
          error: { code: 'WORKER_NOT_SUPPORTED', message: '当前运行环境不支持 Web Worker，正则隔离测试无法执行' }
        });
        return;
      }

      var workerUrl = 'js/ai-workspace-regex-worker.js';
      var worker = null;
      try {
        worker = new Worker(workerUrl);
      } catch (err) {
        resolve({
          requestId: reqId,
          ok: false,
          status: 'error',
          matched: false,
          matchCount: 0,
          matches: [],
          output: input,
          durationMs: 0,
          truncated: false,
          error: { code: 'WORKER_INIT_FAILED', message: '无法初始化正则隔离 Worker：' + String((err && err.message) || '未知错误') }
        });
        return;
      }

      var entry = {
        worker: worker,
        timer: null,
        input: input,
        resolve: resolve,
        settled: false
      };

      entry.timer = setTimeout(function() {
        if (entry.settled) return;
        entry.settled = true;
        terminateWorkerInstance(reqId, false);
        resolve({
          requestId: reqId,
          ok: false,
          status: 'timeout',
          matched: false,
          matchCount: 0,
          matches: [],
          output: input,
          durationMs: timeoutMs,
          truncated: false,
          error: { code: 'EXECUTION_TIMEOUT', message: '正则测试执行超时（超过 ' + timeoutMs + 'ms），请检查表达式是否过于复杂或存在灾难性回溯' }
        });
      }, timeoutMs);

      activeWorkers[reqId] = entry;

      worker.onmessage = function(e) {
        if (entry.settled || !activeWorkers[reqId]) return;
        entry.settled = true;
        terminateWorkerInstance(reqId, false);
        var res = e.data && typeof e.data === 'object' ? e.data : {};
        resolve({
          requestId: reqId,
          ok: res.ok !== false,
          status: res.status || 'success',
          matched: !!res.matched,
          matchCount: Number(res.matchCount) || 0,
          matches: Array.isArray(res.matches) ? res.matches : [],
          output: res.output !== undefined ? String(res.output) : input,
          durationMs: Number(res.durationMs) || 0,
          truncated: !!res.truncated,
          error: res.error || null,
          warnings: Array.isArray(res.warnings) ? res.warnings : []
        });
      };

      worker.onerror = function() {
        if (entry.settled || !activeWorkers[reqId]) return;
        entry.settled = true;
        terminateWorkerInstance(reqId, false);
        resolve({
          requestId: reqId,
          ok: false,
          status: 'error',
          matched: false,
          matchCount: 0,
          matches: [],
          output: input,
          durationMs: 0,
          truncated: false,
          error: { code: 'WORKER_RUNTIME_ERROR', message: '正则 Worker 运行发生未捕获异常' }
        });
      };

      worker.postMessage({
        requestId: reqId,
        pattern: pattern,
        flags: flags,
        replacement: replacement,
        input: input
      });
    });
  }

  function createRequestId() {
    return 'req_' + (++requestCounter) + '_' + Date.now();
  }

  var regexTestApi = {
    createRequestId: createRequestId,
    runRegexTest: runRegexTest,
    cancelRegexTest: cancelRegexTest
  };

  global.AiWorkspaceRegexTest = regexTestApi;
})(typeof window !== 'undefined' ? window : globalThis);
