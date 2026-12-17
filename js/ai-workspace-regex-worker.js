// ai-workspace-regex-worker.js — 知屿/织梦独立正则匹配与替换隔离运行环境（Web Worker）
(function() {
  'use strict';

  // 辅助：转义正则字面量
  function escapeRegexLiteral(text) {
    var str = String(text != null ? text : '');
    return str.replace(/[.*+?^${}()|[\]\/\\]/g, '\\$&');
  }

  // 严格安全的正则替换字符串展开（原生兼容：$1, $2, $<name>, $&, $`, $', $$, etc.）
  // 不使用危险的 eval 或 new Function，完全通过自定义安全的替换模板解析引擎实现
  function safeStringReplace(input, regex, replacement) {
    var str = String(input != null ? input : '');
    var repTpl = String(replacement != null ? replacement : '');
    
    // 如果没有全局标志，则仅替换第一处
    var globalFlag = regex.global;
    var matches = [];
    var match;
    
    // 重置 lastIndex
    regex.lastIndex = 0;

    var maxIter = 20000;
    var iterCount = 0;

    while ((match = regex.exec(str)) !== null) {
      iterCount++;
      if (iterCount > maxIter) break;

      var matchText = match[0];
      var matchIndex = match.index;
      var matchEnd = matchIndex + matchText.length;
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
        groups: groups
      });

      if (!globalFlag || matchText.length === 0) {
        if (matchText.length === 0) {
          regex.lastIndex = matchIndex + 1;
          if (regex.lastIndex > str.length) break;
        } else {
          break;
        }
      }
    }

    if (matches.length === 0) {
      return { output: str, matches: [], matchCount: 0 };
    }

    var resultChunks = [];
    var lastCursor = 0;
    var recordedMatches = [];

    for (var m = 0; m < matches.length; m++) {
      var item = matches[m];
      resultChunks.push(str.substring(lastCursor, item.index));

      // 解析并应用替换模板
      var expandedRep = renderReplacementTemplate(repTpl, item, str);
      resultChunks.push(expandedRep);

      lastCursor = item.end;

      recordedMatches.push({
        index: m,
        start: item.index,
        end: item.end,
        text: item.matchText,
        captures: item.captures,
        namedCaptures: item.groups
      });

      if (!globalFlag) {
        break;
      }
    }

    resultChunks.push(str.substring(lastCursor));

    return {
      output: resultChunks.join(''),
      matches: recordedMatches,
      matchCount: recordedMatches.length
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
        } else if (next === '<') {
          // Named capture: $<name>
          var closeIdx = tpl.indexOf('>', i + 2);
          if (closeIdx !== -1) {
            var gName = tpl.substring(i + 2, closeIdx).trim();
            var gVal = groups[gName] !== undefined && groups[gName] !== null ? groups[gName] : '';
            res.push(gVal);
            i = closeIdx + 1;
            continue;
          }
        } else if (next >= '0' && next <= '9') {
          // Numeric capture: $1, $10, etc.
          var numStr = next;
          var nextIdx = i + 2;
          // Support two digit capture check if valid
          if (nextIdx < len && tpl.charAt(nextIdx) >= '0' && tpl.charAt(nextIdx) <= '9') {
            var twoDigit = numStr + tpl.charAt(nextIdx);
            var twoIdxNum = parseInt(twoDigit, 10);
            if (twoIdxNum <= captures.length) {
              numStr = twoDigit;
              nextIdx++;
            }
          }
          var capIdx = parseInt(numStr, 10) - 1;
          var val = (capIdx >= 0 && capIdx < captures.length && captures[capIdx] !== undefined && captures[capIdx] !== null) ? captures[capIdx] : '';
          res.push(val);
          i = nextIdx;
          continue;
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
    var flags = String(data.flags != null ? data.flags : 'g');
    var replacement = String(data.replacement != null ? data.replacement : '');
    var input = String(data.input != null ? data.input : '');

    var startTime = Date.now();

    try {
      // 限制输入与模式长度
      if (pattern.length > 16384) {
        self.postMessage({
          requestId: requestId,
          ok: false,
          status: 'error',
          error: { code: 'PATTERN_TOO_LONG', message: '正则表达式长度超过 16 Ki 字符限制' }
        });
        return;
      }
      if (input.length > 102400) {
        self.postMessage({
          requestId: requestId,
          ok: false,
          status: 'error',
          error: { code: 'INPUT_TOO_LONG', message: '测试文本长度超过 100 Ki 字符限制' }
        });
        return;
      }

      var cleanFlags = flags;
      if (cleanFlags.indexOf('g') === -1) {
        cleanFlags += 'g'; // 确保在隔离环境中能够完整收集团组与匹配项
      }

      var regex = new RegExp(pattern, cleanFlags);
      var execRes = safeStringReplace(input, regex, replacement);

      var durationMs = Date.now() - startTime;

      // 限制返回匹配记录数最多 1000 条
      var matches = execRes.matches;
      var truncated = false;
      if (matches.length > 1000) {
        matches = matches.slice(0, 1000);
        truncated = true;
      }

      // 限制输出总长度 512 Ki
      var outputText = execRes.output;
      if (outputText.length > 524288) {
        outputText = outputText.substring(0, 524288) + '\n[输出结果因超出 512 Ki 限制而被截断]';
        truncated = true;
      }

      self.postMessage({
        requestId: requestId,
        ok: true,
        status: 'success',
        matched: execRes.matchCount > 0,
        matchCount: execRes.matchCount,
        matches: matches,
        output: outputText,
        durationMs: durationMs,
        truncated: truncated,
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
