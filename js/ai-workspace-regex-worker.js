// ai-workspace-regex-worker.js — 知屿/织梦独立正则匹配与替换隔离运行环境（Web Worker）
(function() {
  'use strict';

  // 辅助：转义正则字面量
  function escapeRegexLiteral(text) {
    var str = String(text != null ? text : '');
    return str.replace(/[.*+?^${}()|[\]\/\\]/g, '\\$&');
  }

  var MAX_PATTERN_LEN = 16384;
  var MAX_INPUT_LEN = 102400;
  var MAX_OUTPUT_LEN = 524288;
  var MAX_MATCH_ITEMS = 1000;
  var MAX_EXEC_ITER = 20000;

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

  // 严格安全的正则替换字符串展开（原生兼容：$1, $2, $<name>, $&, $`, $', $$, etc.）
  // 不使用危险的 eval 或 new Function，完全通过自定义安全的替换模板解析引擎实现
  function safeStringReplace(input, regex, replacement) {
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
      return { output: str, matches: [], matchCount: 0, truncated: false };
    }

    var resultChunks = [];
    var totalOutLen = 0;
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

          var expandedRep = renderReplacementTemplate(repTpl, item, str);
          if (totalOutLen + expandedRep.length > MAX_OUTPUT_LEN) {
            resultChunks.push(expandedRep.substring(0, MAX_OUTPUT_LEN - totalOutLen));
            totalOutLen = MAX_OUTPUT_LEN;
            outputTruncated = true;
          } else {
            resultChunks.push(expandedRep);
            totalOutLen += expandedRep.length;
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
      matches: recordedMatches,
      matchCount: matches.length,
      truncated: !!(matchTruncated || outputTruncated)
    };
  }

  function renderReplacementTemplate(tpl, matchInfo, fullInput) {
    var res = [];
    var i = 0;
    var len = tpl.length;
    var matchText = matchInfo.matchText;
    var matchIndex = matchInfo.index;
    var matchEnd = matchInfo.end;
    var captures = matchInfo.captures;
    var groups = matchInfo.groups;
    var hasNamedGroups = !!matchInfo.hasNamedGroups;

    while (i < len) {
      var ch = tpl.charAt(i);
      if (ch === '$' && i + 1 < len) {
        var next = tpl.charAt(i + 1);
        if (next === '$') {
          res.push('$');
          i += 2;
          continue;
        } else if (next === '&') {
          res.push(matchText);
          i += 2;
          continue;
        } else if (next === '`') {
          res.push(fullInput.substring(0, matchIndex));
          i += 2;
          continue;
        } else if (next === "'") {
          res.push(fullInput.substring(matchEnd));
          i += 2;
          continue;
        } else if (next === '<' && hasNamedGroups) {
          var closeIdx = tpl.indexOf('>', i + 2);
          if (closeIdx !== -1) {
            var gName = tpl.substring(i + 2, closeIdx);
            var gVal = Object.prototype.hasOwnProperty.call(groups, gName) && groups[gName] !== undefined && groups[gName] !== null
              ? groups[gName]
              : '';
            res.push(gVal);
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
              res.push(capVal2 !== undefined && capVal2 !== null ? capVal2 : '');
              i = nextIdx + 1;
              continue;
            }
          }
          var oneIdxNum = parseInt(numStr, 10);
          if (oneIdxNum >= 1 && oneIdxNum <= captures.length) {
            var capVal1 = captures[oneIdxNum - 1];
            res.push(capVal1 !== undefined && capVal1 !== null ? capVal1 : '');
            i = i + 2;
            continue;
          }
        }
      }
      res.push(ch);
      i++;
    }

    return res.join('');
  }

  // 监听主线程消息
  self.onmessage = function(e) {
    var data = e.data && typeof e.data === 'object' ? e.data : {};
    var requestId = data.requestId || 'req_unknown';
    var pattern = String(data.pattern != null ? data.pattern : '');
    var flags = String(data.flags != null ? data.flags : 'g').trim();
    var replacement = String(data.replacement != null ? data.replacement : '');
    var input = String(data.input != null ? data.input : '');

    var startTime = Date.now();

    try {
      if (pattern.length > MAX_PATTERN_LEN) {
        self.postMessage({
          requestId: requestId,
          ok: false,
          status: 'error',
          error: { code: 'PATTERN_TOO_LONG', message: '正则表达式长度超过 16 Ki 字符限制' }
        });
        return;
      }
      if (input.length > MAX_INPUT_LEN) {
        self.postMessage({
          requestId: requestId,
          ok: false,
          status: 'error',
          error: { code: 'INPUT_TOO_LONG', message: '测试文本长度超过 100 Ki 字符限制' }
        });
        return;
      }

      var regex = new RegExp(pattern, flags);
      var execRes = safeStringReplace(input, regex, replacement);
      var durationMs = Date.now() - startTime;

      self.postMessage({
        requestId: requestId,
        ok: true,
        status: 'success',
        matched: execRes.matchCount > 0,
        matchCount: execRes.matchCount,
        matches: execRes.matches,
        output: execRes.output,
        durationMs: durationMs,
        truncated: !!execRes.truncated,
        warnings: []
      });
    } catch (err) {
      var durationMs = Date.now() - startTime;
      self.postMessage({
        requestId: requestId,
        ok: false,
        status: 'error',
        error: { code: 'EXECUTION_EXCEPTION', message: String((err && err.message) || '正则执行发生异常') },
        durationMs: durationMs
      });
    }
  };
})();
