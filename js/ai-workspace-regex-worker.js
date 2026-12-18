// ai-workspace-regex-worker.js — 知屿/织梦独立正则匹配与替换隔离运行环境（Web Worker）
(function() {
  'use strict';

  // 辅助：转义正则字面量
  function escapeRegexLiteral(text) {
    var str = String(text != null ? text : '');
    return str.replace(/[.*+?^${}()|[\]\/\\]/g, '\\$&');
  }

  var MAX_PATTERN_LEN = 16384;
  var MAX_REPLACEMENT_LEN = 65536;
  var MAX_INPUT_LEN = 102400;
  var MAX_OUTPUT_LEN = 524288;
  var MAX_MATCH_ITEMS = 1000;
  var MAX_EXEC_ITER = 20000;

  function clampPositiveInt(val, fallback, maxCap) {
    var n = Number(val);
    if (!Number.isFinite(n) || n <= 0) return fallback;
    var floored = Math.floor(n);
    if (maxCap > 0 && floored > maxCap) return maxCap;
    return floored;
  }

  function advanceEmptyIndex(str, index, unicodeMode) {
    if (unicodeMode && index < str.length) {
      var code = str.charCodeAt(index);
      if (code >= 0xd800 && code <= 0xdbff && index + 1 < str.length) {
        var nextCode = str.charCodeAt(index + 1);
        if (nextCode >= 0xdc00 && nextCode <= 0xdfff) {
          return index + 2;
        }
      }
    }
    return index + 1;
  }

  function validateFlagsWorker(flags) {
    var flg = String(flags != null ? flags : '').trim();
    var validFlagsChars = ['g', 'i', 'm', 's', 'u', 'y', 'd', 'v'];
    var seenFlags = {};
    var hasU = false;
    var hasV = false;
    for (var i = 0; i < flg.length; i++) {
      var c = flg.charAt(i);
      if (validFlagsChars.indexOf(c) === -1) {
        return { valid: false, error: '包含未知的正则修饰符: ' + c };
      }
      if (seenFlags[c]) {
        return { valid: false, error: '正则修饰符不能重复: ' + c };
      }
      seenFlags[c] = true;
      if (c === 'u') hasU = true;
      if (c === 'v') hasV = true;
    }
    if (hasU && hasV) {
      return { valid: false, error: '修饰符 u 和 v 不能同时启用' };
    }
    return { valid: true, flags: flg };
  }

  // 严格安全的正则替换字符串展开（原生兼容：$1, $2, $<name>, $&, $`, $', $$, etc.）
  // 不使用危险的 eval 或 new Function，并在展开前严格限制最大字符膨胀上限
  function renderReplacementTemplateSafe(tpl, matchInfo, fullInput, maxExpandLen) {
    var res = [];
    var outLen = 0;
    var i = 0;
    var len = tpl.length;
    var matchText = matchInfo.matchText;
    var matchIndex = matchInfo.index;
    var matchEnd = matchInfo.end;
    var captures = matchInfo.captures;
    var groups = matchInfo.groups;
    var hasNamedGroups = !!matchInfo.hasNamedGroups;
    var capLen = maxExpandLen > 0 ? maxExpandLen : 0;

    function pushPiece(piece) {
      if (capLen > 0 && outLen + piece.length > capLen) {
        return false;
      }
      res.push(piece);
      outLen += piece.length;
      return true;
    }

    while (i < len) {
      var ch = tpl.charAt(i);
      if (ch === '$' && i + 1 < len) {
        var next = tpl.charAt(i + 1);
        if (next === '$') {
          if (!pushPiece('$')) return { overflow: true, text: '', length: outLen + 1 };
          i += 2;
          continue;
        } else if (next === '&') {
          if (!pushPiece(matchText)) return { overflow: true, text: '', length: outLen + matchText.length };
          i += 2;
          continue;
        } else if (next === '`') {
          var prefixPiece = fullInput.substring(0, matchIndex);
          if (!pushPiece(prefixPiece)) return { overflow: true, text: '', length: outLen + prefixPiece.length };
          i += 2;
          continue;
        } else if (next === "'") {
          var suffixPiece = fullInput.substring(matchEnd);
          if (!pushPiece(suffixPiece)) return { overflow: true, text: '', length: outLen + suffixPiece.length };
          i += 2;
          continue;
        } else if (next === '<' && hasNamedGroups) {
          var closeIdx = tpl.indexOf('>', i + 2);
          if (closeIdx !== -1) {
            var gName = tpl.substring(i + 2, closeIdx);
            var gVal = Object.prototype.hasOwnProperty.call(groups, gName) && groups[gName] !== undefined && groups[gName] !== null
              ? groups[gName]
              : '';
            if (!pushPiece(gVal)) return { overflow: true, text: '', length: outLen + gVal.length };
            i = closeIdx + 1;
            continue;
          }
        } else if (next >= '0' && next <= '9') {
          var numStr = next;
          var nextIdx = i + 2;
          if (nextIdx < len && tpl.charAt(nextIdx) >= '0' && tpl.charAt(nextIdx) <= '9') {
            var twoDigit = numStr + tpl.charAt(nextIdx);
            var twoIdxNum = parseInt(twoDigit, 10);
            if (twoIdxNum >= 1 && twoIdxNum <= captures.length) {
              var capVal2 = captures[twoIdxNum - 1];
              var capPiece2 = capVal2 !== undefined && capVal2 !== null ? capVal2 : '';
              if (!pushPiece(capPiece2)) return { overflow: true, text: '', length: outLen + capPiece2.length };
              i = nextIdx + 1;
              continue;
            }
          }
          var oneIdxNum = parseInt(numStr, 10);
          if (oneIdxNum >= 1 && oneIdxNum <= captures.length) {
            var capVal1 = captures[oneIdxNum - 1];
            var capPiece1 = capVal1 !== undefined && capVal1 !== null ? capVal1 : '';
            if (!pushPiece(capPiece1)) return { overflow: true, text: '', length: outLen + capPiece1.length };
            i = i + 2;
            continue;
          }
        }
      }
      if (!pushPiece(ch)) return { overflow: true, text: '', length: outLen + 1 };
      i++;
    }

    return { overflow: false, text: res.join(''), length: outLen };
  }

  function safeStringReplacePipeline(input, regex, replacement, opts) {
    var str = String(input != null ? input : '');
    var repTpl = String(replacement != null ? replacement : '');
    var maxOutputLen = clampPositiveInt(opts.maxOutputLen, MAX_OUTPUT_LEN, MAX_OUTPUT_LEN);
    var maxExecIter = clampPositiveInt(opts.maxExecIter, MAX_EXEC_ITER, MAX_EXEC_ITER);
    var maxProducedLen = clampPositiveInt(opts.maxProducedLen, maxOutputLen, MAX_OUTPUT_LEN);

    var globalFlag = !!regex.global;
    var stickyFlag = !!regex.sticky;
    var unicodeMode = !!(regex.unicode || regex.unicodeSets);

    regex.lastIndex = 0;

    var resultChunks = [];
    var totalOutLen = 0;
    var totalProducedLen = 0;
    var lastCursor = 0;
    var matchCount = 0;
    var match;

    while ((match = regex.exec(str)) !== null) {
      matchCount++;
      if (matchCount > maxExecIter) {
        return {
          ok: false,
          errorCode: 'EXECUTION_ITER_LIMIT',
          errorMessage: '单条正则匹配次数超过安全上限 (' + maxExecIter + ')'
        };
      }

      var matchText = match[0];
      var matchIndex = match.index;
      var matchEnd = matchIndex + matchText.length;
      var hasNamedGroups = match.groups !== undefined;
      var groups = match.groups || {};
      var captures = [];
      for (var i = 1; i < match.length; i++) {
        captures.push(match[i]);
      }

      var betweenLen = matchIndex - lastCursor;
      if (totalOutLen + betweenLen > maxOutputLen) {
        return {
          ok: false,
          errorCode: 'OUTPUT_TOO_LONG',
          errorMessage: '正则输出长度超过单条安全上限 (' + maxOutputLen + ' 字符)'
        };
      }
      if (betweenLen > 0) {
        resultChunks.push(str.substring(lastCursor, matchIndex));
        totalOutLen += betweenLen;
      }

      var remainingOutBudget = maxOutputLen - totalOutLen;
      var remainingProducedBudget = maxProducedLen - totalProducedLen;
      var expandBudget = remainingOutBudget < remainingProducedBudget ? remainingOutBudget : remainingProducedBudget;
      if (expandBudget < 0) expandBudget = 0;

      var expandedRes = renderReplacementTemplateSafe(
        repTpl,
        {
          matchText: matchText,
          index: matchIndex,
          end: matchEnd,
          captures: captures,
          groups: groups,
          hasNamedGroups: hasNamedGroups
        },
        str,
        expandBudget
      );

      if (expandedRes.overflow) {
        var overflowIsProduced = totalProducedLen + expandedRes.length > maxProducedLen;
        return {
          ok: false,
          errorCode: overflowIsProduced ? 'REPLACEMENT_EXPANSION_LIMIT' : 'OUTPUT_TOO_LONG',
          errorMessage: overflowIsProduced
            ? '正则替换展开生成总量超过安全上限 (' + maxProducedLen + ' 字符)'
            : '正则输出长度超过单条安全上限 (' + maxOutputLen + ' 字符)'
        };
      }

      totalProducedLen += expandedRes.length;
      if (expandedRes.length > 0) {
        resultChunks.push(expandedRes.text);
        totalOutLen += expandedRes.length;
      }

      lastCursor = matchEnd;

      if (!globalFlag) {
        break;
      }

      if (matchText.length === 0) {
        var nextPos = advanceEmptyIndex(str, matchIndex, unicodeMode);
        if (nextPos > str.length) break;
        regex.lastIndex = nextPos;
        if (stickyFlag && regex.lastIndex > str.length) break;
      }
    }

    if (matchCount === 0) {
      return {
        ok: true,
        output: str,
        changed: false,
        matches: [],
        matchCount: 0,
        producedReplacementLen: 0,
        truncated: false
      };
    }

    var tailLen = str.length - lastCursor;
    if (totalOutLen + tailLen > maxOutputLen) {
      return {
        ok: false,
        errorCode: 'OUTPUT_TOO_LONG',
        errorMessage: '正则输出长度超过单条安全上限 (' + maxOutputLen + ' 字符)'
      };
    }
    if (tailLen > 0) {
      resultChunks.push(str.substring(lastCursor));
      totalOutLen += tailLen;
    }

    var outputText = resultChunks.join('');
    return {
      ok: true,
      output: outputText,
      changed: outputText !== str,
      matches: [],
      matchCount: matchCount,
      producedReplacementLen: totalProducedLen,
      truncated: false
    };
  }

  function safeStringReplaceTestMode(input, regex, replacement) {
    var str = String(input != null ? input : '');
    var repTpl = String(replacement != null ? replacement : '');

    var globalFlag = !!regex.global;
    var stickyFlag = !!regex.sticky;
    var unicodeMode = !!(regex.unicode || regex.unicodeSets);
    var matches = [];
    var match;

    regex.lastIndex = 0;

    var iterCount = 0;
    var matchTruncated = false;

    while ((match = regex.exec(str)) !== null) {
      iterCount++;
      if (iterCount > MAX_EXEC_ITER) {
        matchTruncated = true;
        break;
      }

      var matchText = match[0];
      var matchIndex = match.index;
      var matchEnd = matchIndex + matchText.length;
      var hasNamedGroups = match.groups !== undefined;
      var groups = match.groups || {};
      var captures = [];
      for (var i = 1; i < match.length; i++) {
        captures.push(match[i]);
      }

      matches.push({
        matchText: matchText,
        index: matchIndex,
        end: matchEnd,
        captures: captures,
        groups: groups,
        hasNamedGroups: hasNamedGroups
      });

      if (!globalFlag) {
        break;
      }

      if (matchText.length === 0) {
        var nextPos = advanceEmptyIndex(str, matchIndex, unicodeMode);
        if (nextPos > str.length) break;
        regex.lastIndex = nextPos;
        if (stickyFlag && regex.lastIndex > str.length) break;
      }
    }

    if (matches.length === 0) {
      return { output: str, changed: false, matches: [], matchCount: 0, producedReplacementLen: 0, truncated: false };
    }

    var resultChunks = [];
    var totalOutLen = 0;
    var totalProducedLen = 0;
    var lastCursor = 0;
    var recordedMatches = [];
    var outputTruncated = false;

    for (var m = 0; m < matches.length; m++) {
      var item = matches[m];

      if (recordedMatches.length < MAX_MATCH_ITEMS) {
        recordedMatches.push({
          index: m,
          start: item.index,
          end: item.end,
          text: item.matchText,
          captures: item.captures,
          namedCaptures: item.groups
        });
      } else {
        matchTruncated = true;
      }

      if (!outputTruncated) {
        var between = str.substring(lastCursor, item.index);
        if (totalOutLen + between.length > MAX_OUTPUT_LEN) {
          resultChunks.push(between.substring(0, MAX_OUTPUT_LEN - totalOutLen));
          totalOutLen = MAX_OUTPUT_LEN;
          outputTruncated = true;
        } else {
          resultChunks.push(between);
          totalOutLen += between.length;

          var remainingLen = MAX_OUTPUT_LEN - totalOutLen;
          var expandedRes = renderReplacementTemplateSafe(repTpl, item, str, remainingLen + 1);
          if (expandedRes.overflow) {
            var expandedPartial = renderReplacementTemplateSafe(repTpl, item, str, 0).text;
            totalProducedLen += expandedPartial.length;
            resultChunks.push(expandedPartial.substring(0, remainingLen));
            totalOutLen = MAX_OUTPUT_LEN;
            outputTruncated = true;
          } else {
            totalProducedLen += expandedRes.length;
            resultChunks.push(expandedRes.text);
            totalOutLen += expandedRes.length;
          }
        }
        lastCursor = item.end;
      }
    }

    if (!outputTruncated) {
      var tail = str.substring(lastCursor);
      if (totalOutLen + tail.length > MAX_OUTPUT_LEN) {
        resultChunks.push(tail.substring(0, MAX_OUTPUT_LEN - totalOutLen));
        outputTruncated = true;
      } else {
        resultChunks.push(tail);
      }
    }

    var outputText = resultChunks.join('');
    if (outputTruncated) {
      outputText += '\n[输出结果因超出 512 Ki 限制而被截断]';
    }

    return {
      output: outputText,
      changed: outputText !== str,
      matches: recordedMatches,
      matchCount: matches.length,
      producedReplacementLen: totalProducedLen,
      truncated: !!(matchTruncated || outputTruncated)
    };
  }

  // 监听主线程消息
  self.onmessage = function(e) {
    var data = e.data && typeof e.data === 'object' ? e.data : {};
    var requestId = data.requestId || 'req_unknown';
    var mode = data.mode === 'pipeline' || data.collectMatches === false ? 'pipeline' : 'test';
    var isPipeline = mode === 'pipeline';
    var pattern = String(data.pattern != null ? data.pattern : '');
    var rawFlags = data.flags != null ? String(data.flags) : (isPipeline ? '' : 'g');
    var flags = rawFlags.trim();
    var replacement = String(data.replacement != null ? data.replacement : '');
    var input = String(data.input != null ? data.input : '');
    var maxPatternLen = clampPositiveInt(data.maxPatternLen, MAX_PATTERN_LEN, MAX_PATTERN_LEN);
    var maxReplacementLen = clampPositiveInt(data.maxReplacementLen, MAX_REPLACEMENT_LEN, MAX_REPLACEMENT_LEN);
    var maxInputLen = clampPositiveInt(data.maxInputLen, MAX_INPUT_LEN, MAX_INPUT_LEN);

    var startTime = Date.now();

    try {
      if (!pattern) {
        self.postMessage({
          requestId: requestId,
          ok: false,
          status: 'error',
          error: { code: 'EMPTY_PATTERN', message: '正则表达式不能为空' },
          durationMs: Date.now() - startTime
        });
        return;
      }
      if (pattern.length > maxPatternLen) {
        self.postMessage({
          requestId: requestId,
          ok: false,
          status: 'error',
          error: { code: 'PATTERN_TOO_LONG', message: '正则表达式长度超过安全限制' },
          durationMs: Date.now() - startTime
        });
        return;
      }
      if (replacement.length > maxReplacementLen) {
        self.postMessage({
          requestId: requestId,
          ok: false,
          status: 'error',
          error: { code: 'REPLACEMENT_TOO_LONG', message: '替换模板长度超过安全限制' },
          durationMs: Date.now() - startTime
        });
        return;
      }
      if (input.length > maxInputLen) {
        self.postMessage({
          requestId: requestId,
          ok: false,
          status: 'error',
          error: { code: 'INPUT_TOO_LONG', message: '输入文本长度超过安全限制' },
          durationMs: Date.now() - startTime
        });
        return;
      }

      var flagCheck = validateFlagsWorker(flags);
      if (!flagCheck.valid) {
        self.postMessage({
          requestId: requestId,
          ok: false,
          status: 'error',
          error: { code: 'INVALID_FLAGS', message: flagCheck.error },
          durationMs: Date.now() - startTime
        });
        return;
      }

      var regex = new RegExp(pattern, flagCheck.flags);

      if (isPipeline) {
        var pipeRes = safeStringReplacePipeline(input, regex, replacement, {
          maxOutputLen: data.maxOutputLen,
          maxExecIter: data.maxExecIter,
          maxProducedLen: data.maxProducedLen
        });
        var pipeDuration = Date.now() - startTime;
        if (!pipeRes.ok) {
          self.postMessage({
            requestId: requestId,
            ok: false,
            status: 'error',
            error: { code: pipeRes.errorCode, message: pipeRes.errorMessage },
            durationMs: pipeDuration
          });
          return;
        }
        self.postMessage({
          requestId: requestId,
          ok: true,
          status: 'success',
          matched: pipeRes.matchCount > 0,
          changed: !!pipeRes.changed,
          matchCount: pipeRes.matchCount,
          matches: [],
          output: pipeRes.output,
          producedReplacementLen: pipeRes.producedReplacementLen,
          durationMs: pipeDuration,
          truncated: false,
          warnings: []
        });
        return;
      }

      var execRes = safeStringReplaceTestMode(input, regex, replacement);
      var durationMs = Date.now() - startTime;

      self.postMessage({
        requestId: requestId,
        ok: true,
        status: 'success',
        matched: execRes.matchCount > 0,
        changed: !!execRes.changed,
        matchCount: execRes.matchCount,
        matches: execRes.matches,
        output: execRes.output,
        producedReplacementLen: execRes.producedReplacementLen,
        durationMs: durationMs,
        truncated: !!execRes.truncated,
        warnings: []
      });
    } catch (err) {
      var errDuration = Date.now() - startTime;
      self.postMessage({
        requestId: requestId,
        ok: false,
        status: 'error',
        error: { code: 'EXECUTION_EXCEPTION', message: String((err && err.message) || '正则执行发生异常') },
        durationMs: errDuration
      });
    }
  };
})();
