// js/custom-plugin-runner.js — 知屿 ZIP 插件安全隔离运行沙箱与受控工具执行桥梁模块
(function(global) {
  'use strict';

  var pendingRequests = new Map();

  window.addEventListener('message', function(event) {
    var data = event.data;
    if (!data || typeof data !== 'object') return;

    if (data.type === 'ZHIYU_TOOL_RESPONSE') {
      var requestId = data.requestId;
      var pending = pendingRequests.get(requestId);
      if (pending) {
        pendingRequests.delete(requestId);
        if (pending.timer) clearTimeout(pending.timer);
        if (data.ok) {
          pending.resolve(data.result);
        } else {
          pending.reject(new Error(data.error || 'ZIP 插件工具执行返回错误'));
        }
      }
    }
  });

  function revokeAllBlobUrls(urlList) {
    if (!Array.isArray(urlList)) return;
    urlList.forEach(function(url) {
      try {
        URL.revokeObjectURL(url);
      } catch (_) {}
    });
  }

  async function invokeZipPluginTool(pluginId, toolName, params, options) {
    var pid = String(pluginId || '').trim();
    var tName = String(toolName || '').trim();
    if (!pid || !tName) {
      return { ok: false, error: '插件 ID 或工具名称不能为空' };
    }

    if (!window.db || !window.db.customPlugins) {
      return { ok: false, error: '本地数据库不可用' };
    }

    var record = await window.db.customPlugins.get(pid);
    if (!record || !record.isZipPlugin) {
      return { ok: false, error: '未找到该 ZIP 插件: ' + pid };
    }

    var tools = Array.isArray(record.tools) ? record.tools : [];
    var toolDecl = tools.find(function(t) { return t.name === tName; });
    if (!toolDecl) {
      return { ok: false, error: '该 ZIP 插件未声明或未授权该工具: ' + tName };
    }

    var p = params && typeof params === 'object' ? params : {};
    var requiredList = toolDecl.parameters && Array.isArray(toolDecl.parameters.required) ? toolDecl.parameters.required : [];

    for (var i = 0; i < requiredList.length; i++) {
      var reqKey = requiredList[i];
      if (p[reqKey] === undefined || p[reqKey] === null || String(p[reqKey]).trim() === '') {
        return { ok: false, error: '工具调用缺少必填参数: ' + reqKey };
      }
    }

    var files = record.files || {};
    var entryPath = record.entryPath || 'index.html';
    var blobUrls = [];
    var pathUrlMap = new Map();

    try {
      for (var fPath in files) {
        if (!Object.prototype.hasOwnProperty.call(files, fPath)) continue;
        var buf = files[fPath];
        var mimeType = getMimeType(fPath);
        var blob = new Blob([buf], { type: mimeType });
        var bUrl = URL.createObjectURL(blob);
        blobUrls.push(bUrl);
        pathUrlMap.set(fPath, bUrl);
        pathUrlMap.set(fPath.replace(/^\.\//, ''), bUrl);
      }
    } catch (err) {
      revokeAllBlobUrls(blobUrls);
      return { ok: false, error: '构建插件沙箱资源失败: ' + err.message };
    }

    var entryBuffer = files[entryPath] || files[entryPath.replace(/^\.\//, '')];
    if (!entryBuffer) {
      for (var fp in files) {
        if (record.manifest && record.manifest.main && (fp.endsWith('/' + record.manifest.main) || fp === record.manifest.main)) {
          entryBuffer = files[fp];
          entryPath = fp;
          break;
        }
      }
    }

    if (!entryBuffer) {
      revokeAllBlobUrls(blobUrls);
      return { ok: false, error: '未找到插件入口文件' };
    }

    var textDecoder = new TextDecoder('utf-8');
    var htmlContent = textDecoder.decode(entryBuffer);
    var basePath = entryPath.includes('/') ? entryPath.slice(0, entryPath.lastIndexOf('/') + 1) : '';

    htmlContent = htmlContent.replace(/(?:src|href)=["']([^"'#:]+)["']/gi, function(match, refPath) {
      var trimmed = refPath.trim();
      if (!trimmed || trimmed.startsWith('http://') || trimmed.startsWith('https://') || trimmed.startsWith('data:') || trimmed.startsWith('blob:')) {
        return match;
      }
      var resolved = sanitizePathJoin(basePath, trimmed);
      var mappedUrl = pathUrlMap.get(resolved) || pathUrlMap.get(trimmed) || pathUrlMap.get(trimmed.replace(/^\.\//, ''));
      if (mappedUrl) {
        return match.replace(refPath, mappedUrl);
      }
      return match;
    });

    var entryBlob = new Blob([htmlContent], { type: 'text/html;charset=utf-8' });
    var entryBlobUrl = URL.createObjectURL(entryBlob);
    blobUrls.push(entryBlobUrl);

    var hiddenFrame = document.createElement('iframe');
    hiddenFrame.sandbox = 'allow-scripts';
    hiddenFrame.style.display = 'none';
    hiddenFrame.src = entryBlobUrl;
    document.body.appendChild(hiddenFrame);

    var requestId = 'req_' + Date.now() + '_' + Math.random().toString(36).slice(2, 8);
    var timeoutMs = Number(options && options.timeoutMs) || 15000;

    var promise = new Promise(function(resolve, reject) {
      var timer = setTimeout(function() {
        pendingRequests.delete(requestId);
        reject(new Error('ZIP 插件工具执行超时（' + Math.round(timeoutMs / 1000) + ' 秒）'));
      }, timeoutMs);

      pendingRequests.set(requestId, { resolve: resolve, reject: reject, timer: timer });

      setTimeout(function() {
        try {
          if (hiddenFrame && hiddenFrame.contentWindow) {
            hiddenFrame.contentWindow.postMessage({
              type: 'ZHIYU_TOOL_REQUEST',
              requestId: requestId,
              pluginId: pluginId,
              toolName: toolName,
              params: p
            }, '*');
          } else {
            pendingRequests.delete(requestId);
            clearTimeout(timer);
            reject(new Error('插件沙箱 iframe 实例不可用'));
          }
        } catch (postErr) {
          pendingRequests.delete(requestId);
          clearTimeout(timer);
          reject(new Error('发送工具调用指令失败: ' + postErr.message));
        }
      }, 350);
    });

    try {
      var result = await promise;
      hiddenFrame.remove();
      revokeAllBlobUrls(blobUrls);
      return { ok: true, data: result };
    } catch (err) {
      hiddenFrame.remove();
      revokeAllBlobUrls(blobUrls);
      return { ok: false, error: err.message || String(err) };
    }
  }

  function openZipPluginToolTester(pluginRecord) {
    if (!pluginRecord || !Array.isArray(pluginRecord.tools) || !pluginRecord.tools.length) {
      if (typeof window.toast === 'function') window.toast('该 ZIP 插件未声明任何 AI 工具');
      return;
    }

    var backdrop = document.createElement('div');
    backdrop.className = 'aiw-ws-modal-backdrop open';
    backdrop.style.zIndex = '99999';

    var toolsOptionsHtml = pluginRecord.tools.map(function(t) {
      return '<option value="' + escapeHtml(t.name) + '">' + escapeHtml(t.title || t.name) + ' (' + escapeHtml(t.name) + ')</option>';
    }).join('');

    backdrop.innerHTML =
      '<div class="aiw-ws-modal" role="dialog" aria-modal="true" style="width:90%;max-width:540px;">' +
        '<div class="aiw-ws-modal-head">' +
          '<div class="aiw-ws-modal-title">测试 ZIP 插件工具: ' + escapeHtml(pluginRecord.name) + '</div>' +
          '<button type="button" class="aiw-ws-modal-close" id="cpt-close"><i class="fa-solid fa-xmark"></i></button>' +
        '</div>' +
        '<div class="aiw-ws-modal-body">' +
          '<div style="display:flex;flex-direction:column;gap:12px;">' +
            '<div>' +
              '<label class="cs-field-label">选择工具</label>' +
              '<select class="input-field" id="cpt-tool-select">' + toolsOptionsHtml + '</select>' +
            '</div>' +
            '<div>' +
              '<label class="cs-field-label">调用参数 (JSON)</label>' +
              '<textarea class="input-field cs-textarea" id="cpt-params" rows="4" placeholder="{}">{}</textarea>' +
            '</div>' +
            '<button class="btn-pill btn-full" id="cpt-submit" type="button">安全执行工具</button>' +
            '<div>' +
              '<label class="cs-field-label">执行结果</label>' +
              '<pre id="cpt-output" style="background:#f4f4f6;padding:10px;border-radius:8px;font-size:12px;max-height:160px;overflow:auto;color:#333;">点击上方按钮开始测试...</pre>' +
            '</div>' +
          '</div>' +
        '</div>' +
      '</div>';

    document.body.appendChild(backdrop);
    backdrop.querySelector('#cpt-close').addEventListener('click', function() { backdrop.remove(); });
    backdrop.addEventListener('click', function(e) { if (e.target === backdrop) backdrop.remove(); });

    backdrop.querySelector('#cpt-submit').addEventListener('click', async function() {
      var toolName = backdrop.querySelector('#cpt-tool-select').value;
      var rawParams = backdrop.querySelector('#cpt-params').value.trim();
      var parsedParams = {};
      try {
        parsedParams = rawParams ? JSON.parse(rawParams) : {};
      } catch (_) {
        if (typeof window.toast === 'function') window.toast('参数 JSON 格式无效');
        return;
      }

      var outputPre = backdrop.querySelector('#cpt-output');
      outputPre.textContent = '正在执行工具 ' + toolName + '...';

      var res = await invokeZipPluginTool(pluginRecord.id, toolName, parsedParams, { timeoutMs: 15000 });
      outputPre.textContent = JSON.stringify(res, null, 2);
    });
  }

  async function openZipPluginRunner(pluginRecord) {
    if (!pluginRecord || !pluginRecord.files || !pluginRecord.entryPath) {
      if (typeof window.toast === 'function') window.toast('插件文件数据无效');
      return;
    }

    var files = pluginRecord.files;
    var entryPath = pluginRecord.entryPath;
    var blobUrls = [];
    var pathUrlMap = new Map();

    try {
      for (var fPath in files) {
        if (!Object.prototype.hasOwnProperty.call(files, fPath)) continue;
        var buf = files[fPath];
        var mimeType = getMimeType(fPath);
        var blob = new Blob([buf], { type: mimeType });
        var bUrl = URL.createObjectURL(blob);
        blobUrls.push(bUrl);
        pathUrlMap.set(fPath, bUrl);
        pathUrlMap.set(fPath.replace(/^\.\//, ''), bUrl);
      }
    } catch (err) {
      revokeAllBlobUrls(blobUrls);
      if (typeof window.toast === 'function') window.toast('创建插件资源失败: ' + (err.message || err));
      return;
    }

    var entryBuffer = files[entryPath] || files[entryPath.replace(/^\.\//, '')];
    if (!entryBuffer) {
      for (var p in files) {
        if (pluginRecord.manifest && pluginRecord.manifest.main && (p.endsWith('/' + pluginRecord.manifest.main) || p === pluginRecord.manifest.main)) {
          entryBuffer = files[p];
          entryPath = p;
          break;
        }
      }
    }

    if (!entryBuffer) {
      revokeAllBlobUrls(blobUrls);
      if (typeof window.toast === 'function') window.toast('未找到插件入口文件: ' + (pluginRecord.manifest ? pluginRecord.manifest.main : 'index.html'));
      return;
    }

    var textDecoder = new TextDecoder('utf-8');
    var htmlContent = textDecoder.decode(entryBuffer);
    var basePath = entryPath.includes('/') ? entryPath.slice(0, entryPath.lastIndexOf('/') + 1) : '';

    htmlContent = htmlContent.replace(/(?:src|href)=["']([^"'#:]+)["']/gi, function(match, refPath) {
      var trimmed = refPath.trim();
      if (!trimmed || trimmed.startsWith('http://') || trimmed.startsWith('https://') || trimmed.startsWith('data:') || trimmed.startsWith('blob:')) {
        return match;
      }
      var resolved = sanitizePathJoin(basePath, trimmed);
      var mappedUrl = pathUrlMap.get(resolved) || pathUrlMap.get(trimmed) || pathUrlMap.get(trimmed.replace(/^\.\//, ''));
      if (mappedUrl) {
        return match.replace(refPath, mappedUrl);
      }
      return match;
    });

    var entryBlob = new Blob([htmlContent], { type: 'text/html;charset=utf-8' });
    var entryBlobUrl = URL.createObjectURL(entryBlob);
    blobUrls.push(entryBlobUrl);

    var backdrop = document.createElement('div');
    backdrop.className = 'aiw-ws-modal-backdrop open';
    backdrop.style.zIndex = '99999';

    backdrop.innerHTML =
      '<div class="aiw-ws-modal" role="dialog" aria-modal="true" style="width:90%;max-width:720px;height:82vh;display:flex;flex-direction:column;padding:0;overflow:hidden;border-radius:16px;">' +
        '<div class="aiw-ws-modal-head" style="padding:12px 16px;background:var(--aiw-bg-card, #fff);border-bottom:1px solid var(--aiw-border, #eee);display:flex;align-items:center;justify-content:space-between;">' +
          '<div style="display:flex;align-items:center;gap:8px;font-weight:600;font-size:15px;">' +
            '<i class="fa-solid fa-puzzle-piece" style="color:var(--aiw-pink-deep);"></i>' +
            '<span>' + escapeHtml(pluginRecord.name || 'ZIP 插件') + '</span>' +
            '<span class="pt-badge category" style="font-size:11px;background:#e5e7eb;color:#374151;padding:2px 6px;border-radius:4px;">v' + escapeHtml(pluginRecord.version || '1.0.0') + '</span>' +
          '</div>' +
          '<button type="button" class="aiw-ws-modal-close" id="cpr-close-btn" style="background:none;border:none;font-size:18px;cursor:pointer;color:var(--aiw-sub);"><i class="fa-solid fa-xmark"></i></button>' +
        '</div>' +
        '<div style="flex:1;position:relative;background:#000;width:100%;height:100%;">' +
          '<iframe id="cpr-sandbox-iframe" sandbox="allow-scripts" style="width:100%;height:100%;border:none;background:#fff;" src="' + entryBlobUrl + '"></iframe>' +
        '</div>' +
      '</div>';

    document.body.appendChild(backdrop);

    function cleanup() {
      try {
        var iframe = backdrop.querySelector('#cpr-sandbox-iframe');
        if (iframe) iframe.src = 'about:blank';
      } catch (_) {}
      backdrop.remove();
      revokeAllBlobUrls(blobUrls);
    }

    backdrop.querySelector('#cpr-close-btn').addEventListener('click', cleanup);
    backdrop.addEventListener('click', function(e) {
      if (e.target === backdrop) cleanup();
    });

    var iframeEl = backdrop.querySelector('#cpr-sandbox-iframe');
    if (iframeEl) {
      iframeEl.addEventListener('error', function() {
        if (typeof window.toast === 'function') window.toast('插件沙箱加载异常');
      });
    }
  }

  function getMimeType(filePath) {
    var lower = String(filePath || '').toLowerCase();
    if (lower.endsWith('.html') || lower.endsWith('.htm')) return 'text/html;charset=utf-8';
    if (lower.endsWith('.css')) return 'text/css;charset=utf-8';
    if (lower.endsWith('.js')) return 'application/javascript;charset=utf-8';
    if (lower.endsWith('.json')) return 'application/json;charset=utf-8';
    if (lower.endsWith('.png')) return 'image/png';
    if (lower.endsWith('.jpg') || lower.endsWith('.jpeg')) return 'image/jpeg';
    if (lower.endsWith('.svg')) return 'image/svg+xml';
    if (lower.endsWith('.gif')) return 'image/gif';
    if (lower.endsWith('.webp')) return 'image/webp';
    if (lower.endsWith('.mp3')) return 'audio/mpeg';
    if (lower.endsWith('.wav')) return 'audio/wav';
    return 'application/octet-stream';
  }

  function sanitizePathJoin(base, relative) {
    var parts = (base + relative).split('/');
    var stack = [];
    for (var i = 0; i < parts.length; i++) {
      var part = parts[i];
      if (!part || part === '.') continue;
      if (part === '..') {
        stack.pop();
      } else {
        stack.push(part);
      }
    }
    return stack.join('/');
  }

  function escapeHtml(str) {
    return String(str == null ? '' : str).replace(/[&<>"']/g, function(ch) {
      return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch];
    });
  }

  global.CustomPluginRunner = {
    openZipPluginRunner: openZipPluginRunner,
    invokeZipPluginTool: invokeZipPluginTool,
    openZipPluginToolTester: openZipPluginToolTester
  };

})(typeof window !== 'undefined' ? window : globalThis);
