// ai-workspace-regex-interaction.js — 知屿/织梦公共组件声明式交互协议、安全事件校验与生命周期管理模块（第 10.6.1 阶段）
(function(global) {
  'use strict';

  var INTERACTION_MODULE_VERSION = '10.6.1';
  var PROTOCOL_VERSION = 1;

  // ===== 错误码定义（严格对齐 10.6.1 安全边界） =====
  var ERROR_CODES = Object.freeze({
    INVALID_SCOPE: 'INVALID_SCOPE',
    INVALID_PROTOCOL: 'INVALID_PROTOCOL',
    INVALID_EVENT: 'INVALID_EVENT',
    INVALID_PAYLOAD: 'INVALID_PAYLOAD',
    INSTANCE_NOT_FOUND: 'INSTANCE_NOT_FOUND',
    STALE_INSTANCE: 'STALE_INSTANCE',
    ACTION_NOT_ALLOWED: 'ACTION_NOT_ALLOWED',
    ACTION_NOT_IMPLEMENTED: 'ACTION_NOT_IMPLEMENTED',
    TARGET_NOT_FOUND: 'TARGET_NOT_FOUND',
    TARGET_OUT_OF_SCOPE: 'TARGET_OUT_OF_SCOPE',
    RATE_LIMITED: 'RATE_LIMITED',
    RESOURCE_LIMIT_EXCEEDED: 'RESOURCE_LIMIT_EXCEEDED'
  });

  // ===== 资源与频率上限 =====
  var INTERACTION_LIMITS = Object.freeze({
    MAX_EVENT_SERIALIZED_BYTES: 4096,
    MAX_TARGET_ID_LEN: 128,
    MAX_TARGETS_PER_COMPONENT: 64,
    MAX_TRIGGERS_PER_COMPONENT: 128,
    MAX_STATE_ITEMS_PER_COMPONENT: 128,
    MAX_ACTIONS_PER_SECOND: 20,
    RATE_WINDOW_MS: 1000,
    MAX_PAYLOAD_KEYS: 8,
    MAX_PAYLOAD_STRING_LEN: 128,
    MAX_EVENT_ID_LEN: 128,
    MAX_SEEN_EVENTS_PER_INSTANCE: 200,
    MAX_ACTIVE_INSTANCES: 256
  });

  // ===== 声明式属性白名单 =====
  var DECLARATIVE_ATTRS = Object.freeze({
    ACTION: 'data-aiw-action',
    TARGET: 'data-aiw-target',
    COMPONENT_ID: 'data-aiw-component-id',
    TAB: 'data-aiw-tab'
  });

  var ALLOWED_DECLARATIVE_ATTR_LIST = Object.freeze([
    DECLARATIVE_ATTRS.ACTION,
    DECLARATIVE_ATTRS.TARGET,
    DECLARATIVE_ATTRS.COMPONENT_ID,
    DECLARATIVE_ATTRS.TAB
  ]);

  // ===== 协议事件允许字段（严格扁平白名单） =====
  var ALLOWED_EVENT_KEYS = Object.freeze({
    protocolVersion: true,
    eventId: true,
    componentInstanceId: true,
    componentGeneration: true,
    action: true,
    target: true,
    payload: true
  });

  var PROTOTYPE_POLLUTION_KEY_SET = Object.freeze({
    ['__proto__']: true,
    constructor: true,
    prototype: true,
    toString: true,
    valueOf: true,
    hasOwnProperty: true
  });

  function isPrototypePollutionKey(k) {
    return (
      k === '__proto__' ||
      k === 'constructor' ||
      k === 'prototype' ||
      k === 'toString' ||
      k === 'valueOf' ||
      k === 'hasOwnProperty' ||
      Object.prototype.hasOwnProperty.call(PROTOTYPE_POLLUTION_KEY_SET, k)
    );
  }

  // ===== 应用内建不可变动作注册表 =====
  // 本阶段仅实现最小临时展示状态转换；预留但未完整开放的交互动作明确返回 ACTION_NOT_IMPLEMENTED；
  // 任何不在白名单内的未知动作一律以 ACTION_NOT_ALLOWED 拒绝。
  var SUPPORTED_ACTIONS = Object.freeze({
    toggle: Object.freeze({
      name: 'toggle',
      status: 'implemented',
      requiresTarget: true,
      description: '切换受控目标展开状态'
    }),
    open: Object.freeze({
      name: 'open',
      status: 'implemented',
      requiresTarget: true,
      description: '打开受控目标'
    }),
    close: Object.freeze({
      name: 'close',
      status: 'implemented',
      requiresTarget: true,
      description: '关闭受控目标'
    }),
    'select-tab': Object.freeze({
      name: 'select-tab',
      status: 'implemented',
      requiresTarget: false,
      description: '切换组件当前标签页'
    }),
    reset: Object.freeze({
      name: 'reset',
      status: 'implemented',
      requiresTarget: false,
      description: '重置当前组件临时展示状态'
    }),
    minimize: Object.freeze({
      name: 'minimize',
      status: 'implemented',
      requiresTarget: false,
      description: '最小化当前组件拥有的悬浮面板'
    }),
    restore: Object.freeze({
      name: 'restore',
      status: 'implemented',
      requiresTarget: false,
      description: '恢复当前组件拥有的悬浮面板'
    }),
    'expand-all': Object.freeze({
      name: 'expand-all',
      status: 'implemented',
      requiresTarget: false,
      description: '批量展开当前组件受控目标'
    }),
    'collapse-all': Object.freeze({
      name: 'collapse-all',
      status: 'implemented',
      requiresTarget: false,
      description: '批量收起当前组件受控目标'
    }),
    'set-visible': Object.freeze({
      name: 'set-visible',
      status: 'implemented',
      requiresTarget: false,
      description: '切换当前组件临时可见性'
    })
  });

  var RESERVED_ACTIONS = Object.freeze({});

  var instanceSeq = 0;
  var contextTokenSeq = 0;
  var instanceRegistry = Object.create(null);
  var instanceCreationOrder = [];
  var contextRegistry = Object.create(null);

  function normalizeStrictScope(scope) {
    if (typeof scope !== 'string') return '';
    var clean = scope.trim();
    return (clean === 'zhiyu' || clean === 'dream') ? clean : '';
  }

  function isPlainSafeObject(val) {
    if (!val || typeof val !== 'object' || Array.isArray(val)) return false;
    if (Object.prototype.toString.call(val) !== '[object Object]') return false;
    var proto = Object.getPrototypeOf(val);
    if (proto === null || proto === Object.prototype) return true;
    return (
      Object.getPrototypeOf(proto) === null &&
      typeof proto.constructor === 'function' &&
      proto.constructor.name === 'Object'
    );
  }

  function hasPrototypePollutionProp(obj) {
    if (!obj || typeof obj !== 'object') return false;
    var ownNames = Object.getOwnPropertyNames(obj);
    for (var i = 0; i < ownNames.length; i++) {
      if (isPrototypePollutionKey(ownNames[i])) {
        return true;
      }
    }
    return false;
  }

  function isSafeIdentifier(raw, maxLen) {
    if (typeof raw !== 'string') return false;
    var limit = maxLen || INTERACTION_LIMITS.MAX_TARGET_ID_LEN;
    var trimmed = raw.trim();
    if (!trimmed || trimmed.length > limit) return false;
    if (isPrototypePollutionKey(trimmed)) return false;
    return /^[a-zA-Z0-9_-]+$/.test(trimmed);
  }

  function isSafeActionToken(raw) {
    if (typeof raw !== 'string') return false;
    var trimmed = raw.trim();
    if (!trimmed || trimmed.length > 32) return false;
    if (isPrototypePollutionKey(trimmed)) return false;
    return /^[a-z][a-z0-9-]*$/.test(trimmed);
  }

  function computeContentSignature(str) {
    var text = String(str == null ? '' : str);
    var hash = 2166136261;
    for (var i = 0; i < text.length; i++) {
      hash ^= text.charCodeAt(i);
      hash = Math.imul(hash, 16777619);
    }
    return 'csig_' + (hash >>> 0).toString(36) + '_' + text.length;
  }

  function computeSerializedByteLength(val) {
    try {
      var serialized = JSON.stringify(val);
      if (typeof serialized !== 'string') return Infinity;
      if (typeof TextEncoder === 'function') {
        return new TextEncoder().encode(serialized).length;
      }
      return serialized.length * 2;
    } catch (_) {
      return Infinity;
    }
  }

  function getOrCreateContextEntry(contextId) {
    var cid = String(contextId || '').trim();
    if (!cid) return null;
    var existing = contextRegistry[cid];
    if (!existing || existing.disposed) {
      contextTokenSeq += 1;
      existing = {
        contextId: cid,
        contextToken: 'ictx_' + contextTokenSeq + '_' + Date.now().toString(36),
        disposed: false
      };
      contextRegistry[cid] = existing;
    }
    return existing;
  }

  function getContextEntryIfActive(contextId, contextToken) {
    var cid = String(contextId || '').trim();
    if (!cid) return null;
    var entry = contextRegistry[cid];
    if (!entry || entry.disposed) return null;
    if (contextToken && entry.contextToken !== contextToken) return null;
    return entry;
  }

  function safeParseInertFragment(htmlStr) {
    var src = String(htmlStr == null ? '' : htmlStr);
    if (typeof DOMParser === 'function') {
      try {
        var doc = new DOMParser().parseFromString(
          '<!DOCTYPE html><html><head></head><body>' + src + '</body></html>',
          'text/html'
        );
        return doc && doc.body ? doc.body : null;
      } catch (_) {}
    }
    if (typeof document !== 'undefined' && document.implementation && typeof document.implementation.createHTMLDocument === 'function') {
      try {
        var hDoc = document.implementation.createHTMLDocument('interaction-inert-parse');
        if (hDoc && hDoc.body) {
          hDoc.body.innerHTML = src;
          return hDoc.body;
        }
      } catch (_) {}
    }
    return null;
  }

  function makeResult(ok, errorCode, message, extra) {
    var base = {
      ok: !!ok,
      protocolVersion: PROTOCOL_VERSION,
      errorCode: errorCode || null,
      message: message || null
    };
    if (extra && typeof extra === 'object') {
      var keys = Object.keys(extra);
      for (var i = 0; i < keys.length; i++) {
        base[keys[i]] = extra[keys[i]];
      }
    }
    return Object.freeze(base);
  }

  function extractSafePlainLabel(el, fallback) {
    var raw = '';
    try {
      raw = el && typeof el.textContent === 'string' ? el.textContent : '';
    } catch (_) {
      raw = '';
    }
    var cleaned = String(raw || '').replace(/[\u0000-\u001F\u007F]+/g, ' ').replace(/\s+/g, ' ').trim();
    if (!cleaned) {
      cleaned = String(fallback || '').trim();
    }
    if (cleaned.length > 48) {
      cleaned = cleaned.slice(0, 48).trim();
    }
    return cleaned;
  }

  // ===== 声明式交互协议解析（绝不执行脚本、CSS 选择器或对象路径） =====
  function parseDeclarativeDescriptor(htmlInput) {
    var html = typeof htmlInput === 'string' ? htmlInput : String(htmlInput == null ? '' : htmlInput);
    var warnings = [];
    var rejectedAttrs = [];
    var targetsMap = Object.create(null);
    var targetIds = [];
    var tabsMap = Object.create(null);
    var tabIds = [];
    var triggers = [];
    var controlledTargetSet = Object.create(null);
    var controlledTargets = [];

    if (!html.trim()) {
      return Object.freeze({
        ok: true,
        protocolVersion: PROTOCOL_VERSION,
        targets: Object.freeze([]),
        targetsMap: Object.freeze(Object.create(null)),
        tabs: Object.freeze([]),
        tabsMap: Object.freeze(Object.create(null)),
        triggers: Object.freeze([]),
        controlledTargets: Object.freeze([]),
        warnings: Object.freeze([]),
        rejectedAttrs: Object.freeze([])
      });
    }

    var body = safeParseInertFragment(html);
    if (!body || !body.querySelectorAll) {
      return makeResult(false, ERROR_CODES.INVALID_PROTOCOL, '当前环境不支持安全惰性 HTML 解析', {
        targets: Object.freeze([]),
        tabs: Object.freeze([]),
        triggers: Object.freeze([])
      });
    }

    var allEls = body.querySelectorAll('*');
    for (var i = 0; i < allEls.length; i++) {
      var el = allEls[i];
      var tagLower = String(el.tagName || '').toLowerCase();
      if (tagLower === 'script' || tagLower === 'iframe' || tagLower === 'svg' || tagLower === 'math' || tagLower === 'object' || tagLower === 'embed') {
        rejectedAttrs.push({ reason: 'FORBIDDEN_ELEMENT', detail: tagLower });
        continue;
      }

      var attrs = el.attributes;
      if (!attrs) continue;

      var hasAction = false;
      var rawAction = '';
      var rawTarget = '';
      var rawTab = '';
      var rawCompId = '';

      for (var j = 0; j < attrs.length; j++) {
        var attrName = String(attrs[j].name || '').toLowerCase();
        var attrVal = String(attrs[j].value != null ? attrs[j].value : '');

        if (attrName.indexOf('on') === 0) {
          rejectedAttrs.push({ attr: attrName, reason: 'FORBIDDEN_EVENT_ATTR' });
          continue;
        }
        if (attrName === 'href' || attrName === 'src' || attrName === 'formaction' || attrName === 'action') {
          var normalizedProto = attrVal.replace(/[\u0000-\u0020\u007F]+/g, '').toLowerCase();
          if (/^(javascript|vbscript|livescript):/.test(normalizedProto)) {
            rejectedAttrs.push({ attr: attrName, reason: 'FORBIDDEN_PROTOCOL' });
          }
          continue;
        }

        if (attrName === DECLARATIVE_ATTRS.COMPONENT_ID) {
          rawCompId = attrVal.trim();
        } else if (attrName === DECLARATIVE_ATTRS.ACTION) {
          hasAction = true;
          rawAction = attrVal.trim();
        } else if (attrName === DECLARATIVE_ATTRS.TARGET) {
          rawTarget = attrVal.trim();
        } else if (attrName === DECLARATIVE_ATTRS.TAB) {
          rawTab = attrVal.trim();
        } else if (attrName.indexOf('data-aiw-') === 0) {
          rejectedAttrs.push({ attr: attrName, reason: 'UNKNOWN_DECLARATIVE_ATTR' });
        }
      }

      if (rawCompId) {
        if (!isSafeIdentifier(rawCompId, INTERACTION_LIMITS.MAX_TARGET_ID_LEN)) {
          rejectedAttrs.push({ attr: DECLARATIVE_ATTRS.COMPONENT_ID, reason: 'INVALID_IDENTIFIER' });
        } else if (!targetsMap[rawCompId]) {
          if (targetIds.length >= INTERACTION_LIMITS.MAX_TARGETS_PER_COMPONENT) {
            return makeResult(false, ERROR_CODES.RESOURCE_LIMIT_EXCEEDED, '单组件声明式交互目标数量超过上限 (' + INTERACTION_LIMITS.MAX_TARGETS_PER_COMPONENT + ')', {
              targets: Object.freeze(targetIds.slice()),
              tabs: Object.freeze(tabIds.slice()),
              triggers: Object.freeze(triggers.slice())
            });
          }
          targetsMap[rawCompId] = Object.freeze({
            id: rawCompId,
            tagName: tagLower,
            label: extractSafePlainLabel(el, rawCompId)
          });
          targetIds.push(rawCompId);
        }
      }

      if (rawTab && !hasAction) {
        if (!isSafeIdentifier(rawTab, INTERACTION_LIMITS.MAX_TARGET_ID_LEN)) {
          rejectedAttrs.push({ attr: DECLARATIVE_ATTRS.TAB, reason: 'INVALID_TAB_ID' });
        } else if (!tabsMap[rawTab]) {
          if (tabIds.length >= INTERACTION_LIMITS.MAX_TARGETS_PER_COMPONENT) {
            return makeResult(false, ERROR_CODES.RESOURCE_LIMIT_EXCEEDED, '单组件声明式标签页数量超过上限 (' + INTERACTION_LIMITS.MAX_TARGETS_PER_COMPONENT + ')', {
              targets: Object.freeze(targetIds.slice()),
              tabs: Object.freeze(tabIds.slice()),
              triggers: Object.freeze(triggers.slice())
            });
          }
          tabsMap[rawTab] = Object.freeze({
            id: rawTab,
            tagName: tagLower,
            label: extractSafePlainLabel(el, rawTab)
          });
          tabIds.push(rawTab);
        }
      }

      if (hasAction) {
        if (triggers.length >= INTERACTION_LIMITS.MAX_TRIGGERS_PER_COMPONENT) {
          return makeResult(false, ERROR_CODES.RESOURCE_LIMIT_EXCEEDED, '单组件交互触发声明数量超过上限 (' + INTERACTION_LIMITS.MAX_TRIGGERS_PER_COMPONENT + ')', {
            targets: Object.freeze(targetIds.slice()),
            tabs: Object.freeze(tabIds.slice()),
            triggers: Object.freeze(triggers.slice())
          });
        }
        if (!isSafeActionToken(rawAction)) {
          rejectedAttrs.push({ attr: DECLARATIVE_ATTRS.ACTION, reason: 'INVALID_ACTION_SYNTAX' });
          continue;
        }
        if (!SUPPORTED_ACTIONS[rawAction] && !RESERVED_ACTIONS[rawAction]) {
          rejectedAttrs.push({ attr: DECLARATIVE_ATTRS.ACTION, value: rawAction, reason: 'UNKNOWN_ACTION' });
          continue;
        }
        if (rawTarget && !isSafeIdentifier(rawTarget, INTERACTION_LIMITS.MAX_TARGET_ID_LEN)) {
          rejectedAttrs.push({ attr: DECLARATIVE_ATTRS.TARGET, reason: 'INVALID_TARGET_ID' });
          continue;
        }
        if (rawTab && !isSafeIdentifier(rawTab, INTERACTION_LIMITS.MAX_TARGET_ID_LEN)) {
          rejectedAttrs.push({ attr: DECLARATIVE_ATTRS.TAB, reason: 'INVALID_TAB_ID' });
          continue;
        }
        var triggerLabel = extractSafePlainLabel(el, rawAction === 'select-tab' ? (rawTab || rawAction) : (rawTarget || rawAction));
        if (rawTab) {
          if (!tabsMap[rawTab]) {
            tabsMap[rawTab] = Object.freeze({
              id: rawTab,
              tagName: tagLower,
              label: triggerLabel || rawTab
            });
            tabIds.push(rawTab);
          } else if (tabsMap[rawTab].label === rawTab && triggerLabel && triggerLabel !== rawTab) {
            tabsMap[rawTab] = Object.freeze({
              id: rawTab,
              tagName: tabsMap[rawTab].tagName,
              label: triggerLabel
            });
          }
        }
        if (rawTarget && (rawAction === 'toggle' || rawAction === 'open' || rawAction === 'close') && !controlledTargetSet[rawTarget]) {
          controlledTargetSet[rawTarget] = true;
          controlledTargets.push(rawTarget);
        }
        triggers.push(Object.freeze({
          action: rawAction,
          target: rawTarget || null,
          tab: rawTab || null,
          tagName: tagLower,
          label: triggerLabel
        }));
      }
    }

    if (rejectedAttrs.length > 0) {
      warnings.push('已拦截 ' + rejectedAttrs.length + ' 项非法或不兼容的交互声明属性');
    }

    return Object.freeze({
      ok: true,
      protocolVersion: PROTOCOL_VERSION,
      targets: Object.freeze(targetIds),
      targetsMap: Object.freeze(targetsMap),
      tabs: Object.freeze(tabIds),
      tabsMap: Object.freeze(tabsMap),
      triggers: Object.freeze(triggers),
      controlledTargets: Object.freeze(controlledTargets),
      warnings: Object.freeze(warnings),
      rejectedAttrs: Object.freeze(rejectedAttrs)
    });
  }

  function cloneRuntimeStateSnapshot(instanceRecord) {
    var st = instanceRecord.state;
    return Object.freeze({
      componentInstanceId: instanceRecord.identity.componentInstanceId,
      expandedTargets: Object.freeze(st.expandedTargets.slice()),
      activeTab: st.activeTab,
      activeSubTab: st.activeSubTab != null ? st.activeSubTab : null,
      visible: !!st.visible,
      minimized: !!st.minimized,
      stateItemCount: st.expandedTargets.length + (st.activeTab !== null ? 1 : 0) + (st.activeSubTab != null ? 1 : 0) + 1
    });
  }

  function evictOldestInstanceIfNeeded() {
    while (instanceCreationOrder.length >= INTERACTION_LIMITS.MAX_ACTIVE_INSTANCES) {
      var oldestId = instanceCreationOrder.shift();
      if (oldestId && instanceRegistry[oldestId]) {
        unregisterComponentInstance(oldestId);
      }
    }
  }

  // ===== 组件实例注册 =====
  function registerComponentInstance(contextOpts) {
    var opts = contextOpts && typeof contextOpts === 'object' ? contextOpts : {};
    var cleanScope = normalizeStrictScope(opts.scope);
    if (!cleanScope) {
      return makeResult(false, ERROR_CODES.INVALID_SCOPE, '注册交互组件实例必须提供合法业务作用域 zhiyu 或 dream');
    }

    var contextId = String(opts.contextId || '').trim();
    var conversationId = String(opts.conversationId || opts.chatId || opts.storyId || '').trim();
    var messageId = String(opts.messageId || '').trim();
    var messageRevision = opts.messageRevision != null ? String(opts.messageRevision).trim() : '';

    if (!contextId || !conversationId || !messageId) {
      return makeResult(false, ERROR_CODES.INVALID_PROTOCOL, '缺少 contextId、conversationId 或 messageId，拒绝注册交互组件实例');
    }

    var protoVer = opts.protocolVersion != null ? Number(opts.protocolVersion) : PROTOCOL_VERSION;
    if (protoVer !== PROTOCOL_VERSION) {
      return makeResult(false, ERROR_CODES.INVALID_PROTOCOL, '不支持的交互协议版本: ' + String(opts.protocolVersion));
    }

    var descriptor = null;
    if (opts.descriptor && typeof opts.descriptor === 'object' && Array.isArray(opts.descriptor.targets)) {
      descriptor = opts.descriptor;
    } else if (typeof opts.html === 'string' || typeof opts.sanitizedBodyHtml === 'string') {
      descriptor = parseDeclarativeDescriptor(typeof opts.sanitizedBodyHtml === 'string' ? opts.sanitizedBodyHtml : opts.html);
      if (!descriptor.ok) {
        return makeResult(false, descriptor.errorCode || ERROR_CODES.INVALID_PROTOCOL, descriptor.message || '组件交互声明解析失败');
      }
    } else if (Array.isArray(opts.targets) || Array.isArray(opts.tabs)) {
      var safeTargets = [];
      var safeTargetsMap = Object.create(null);
      var rawTargets = Array.isArray(opts.targets) ? opts.targets : [];
      if (rawTargets.length > INTERACTION_LIMITS.MAX_TARGETS_PER_COMPONENT) {
        return makeResult(false, ERROR_CODES.RESOURCE_LIMIT_EXCEEDED, '声明式目标数量超过上限');
      }
      for (var ti = 0; ti < rawTargets.length; ti++) {
        var tid = String(rawTargets[ti] || '').trim();
        if (!isSafeIdentifier(tid, INTERACTION_LIMITS.MAX_TARGET_ID_LEN)) {
          return makeResult(false, ERROR_CODES.INVALID_PROTOCOL, '存在非法的声明式目标标识');
        }
        if (!safeTargetsMap[tid]) {
          safeTargetsMap[tid] = Object.freeze({ id: tid, tagName: 'div' });
          safeTargets.push(tid);
        }
      }
      var safeTabs = [];
      var safeTabsMap = Object.create(null);
      var rawTabs = Array.isArray(opts.tabs) ? opts.tabs : [];
      if (rawTabs.length > INTERACTION_LIMITS.MAX_TARGETS_PER_COMPONENT) {
        return makeResult(false, ERROR_CODES.RESOURCE_LIMIT_EXCEEDED, '声明式标签页数量超过上限');
      }
      for (var bi = 0; bi < rawTabs.length; bi++) {
        var bid = String(rawTabs[bi] || '').trim();
        if (!isSafeIdentifier(bid, INTERACTION_LIMITS.MAX_TARGET_ID_LEN)) {
          return makeResult(false, ERROR_CODES.INVALID_PROTOCOL, '存在非法的声明式标签页标识');
        }
        if (!safeTabsMap[bid]) {
          safeTabsMap[bid] = Object.freeze({ id: bid, tagName: 'div' });
          safeTabs.push(bid);
        }
      }
      descriptor = Object.freeze({
        ok: true,
        protocolVersion: PROTOCOL_VERSION,
        targets: Object.freeze(safeTargets),
        targetsMap: Object.freeze(safeTargetsMap),
        tabs: Object.freeze(safeTabs),
        tabsMap: Object.freeze(safeTabsMap),
        triggers: Object.freeze([])
      });
    } else {
      descriptor = parseDeclarativeDescriptor('');
    }

    var ctxEntry = getOrCreateContextEntry(contextId);
    if (!ctxEntry) {
      return makeResult(false, ERROR_CODES.INVALID_PROTOCOL, '无法建立有效的展示上下文条目');
    }

    evictOldestInstanceIfNeeded();

    instanceSeq += 1;
    // 宿主独立生成全局唯一组件实例身份，绝不采纳 HTML 内用户声明的 id / data 属性作为可信身份
    var componentInstanceId = 'aiwci_' + cleanScope + '_' + instanceSeq + '_' + Date.now().toString(36);
    var generation = 1;
    var contentSig = typeof opts.contentSignature === 'string' && opts.contentSignature
      ? opts.contentSignature
      : computeContentSignature(typeof opts.sanitizedBodyHtml === 'string' ? opts.sanitizedBodyHtml : (opts.html || ''));

    var initialExpanded = [];
    if (Array.isArray(opts.initialExpandedTargets)) {
      for (var ie = 0; ie < opts.initialExpandedTargets.length; ie++) {
        var candidateT = String(opts.initialExpandedTargets[ie] || '').trim();
        if (descriptor.targetsMap[candidateT] && initialExpanded.indexOf(candidateT) === -1) {
          initialExpanded.push(candidateT);
        }
      }
    }
    var initialTab = null;
    if (opts.initialActiveTab != null) {
      var candTab = String(opts.initialActiveTab).trim();
      if (descriptor.tabsMap[candTab] || descriptor.targetsMap[candTab]) {
        initialTab = candTab;
      }
    }
    var initialSubTab = null;
    if (initialTab !== null && opts.initialActiveSubTab != null) {
      var candSubTab = String(opts.initialActiveSubTab).trim();
      if (isSafeIdentifier(candSubTab, INTERACTION_LIMITS.MAX_TARGET_ID_LEN)) {
        initialSubTab = candSubTab;
      }
    }

    var identity = Object.freeze({
      scope: cleanScope,
      contextId: contextId,
      contextToken: ctxEntry.contextToken,
      conversationId: conversationId,
      messageId: messageId,
      messageRevision: messageRevision,
      componentInstanceId: componentInstanceId,
      componentGeneration: generation,
      protocolVersion: PROTOCOL_VERSION,
      ruleEpoch: Number(opts.ruleEpoch) || 0,
      styleRevision: Number(opts.styleRevision) || 0,
      contentSignature: contentSig,
      componentSlotKey: opts.componentSlotKey ? String(opts.componentSlotKey) : ''
    });

    var record = {
      identity: identity,
      descriptor: descriptor,
      initialState: {
        expandedTargets: initialExpanded.slice(),
        activeTab: initialTab,
        activeSubTab: initialSubTab,
        visible: opts.initialVisible !== false
      },
      state: {
        expandedTargets: initialExpanded,
        activeTab: initialTab,
        activeSubTab: initialSubTab,
        visible: opts.initialVisible !== false
      },
      disposed: false,
      createdAt: Date.now(),
      updatedAt: Date.now(),
      actionTimestamps: [],
      seenEventIds: [],
      seenEventIdSet: Object.create(null)
    };

    instanceRegistry[componentInstanceId] = record;
    instanceCreationOrder.push(componentInstanceId);

    return makeResult(true, null, null, {
      instanceId: componentInstanceId,
      identity: identity,
      descriptor: descriptor,
      state: cloneRuntimeStateSnapshot(record)
    });
  }

  // ===== 与流式复用 / 样式刷新 / 内容微调联动：校准交互实例状态 =====
  function syncComponentInstance(instanceId, updateOpts) {
    var id = String(instanceId || '').trim();
    var rec = instanceRegistry[id];
    if (!rec || rec.disposed) {
      return makeResult(false, ERROR_CODES.INSTANCE_NOT_FOUND, '组件交互实例不存在或已销毁');
    }

    var opts = updateOpts && typeof updateOpts === 'object' ? updateOpts : {};
    if (opts.scope && normalizeStrictScope(opts.scope) !== rec.identity.scope) {
      return makeResult(false, ERROR_CODES.INVALID_SCOPE, '组件作用域不匹配，禁止跨业务同步');
    }
    if (!getContextEntryIfActive(rec.identity.contextId, rec.identity.contextToken)) {
      unregisterComponentInstance(id);
      return makeResult(false, ERROR_CODES.STALE_INSTANCE, '所属展示上下文已销毁');
    }

    var nextMsgRev = opts.messageRevision != null ? String(opts.messageRevision).trim() : rec.identity.messageRevision;
    var nextRuleEpoch = opts.ruleEpoch != null ? Number(opts.ruleEpoch) || 0 : rec.identity.ruleEpoch;
    var nextStyleRev = opts.styleRevision != null ? Number(opts.styleRevision) || 0 : rec.identity.styleRevision;
    var nextContentSig = typeof opts.contentSignature === 'string' && opts.contentSignature
      ? opts.contentSignature
      : (typeof opts.sanitizedBodyHtml === 'string'
        ? computeContentSignature(opts.sanitizedBodyHtml)
        : rec.identity.contentSignature);

    var nextDescriptor = rec.descriptor;
    if (opts.descriptor && typeof opts.descriptor === 'object' && Array.isArray(opts.descriptor.targets)) {
      nextDescriptor = opts.descriptor;
    } else if (typeof opts.sanitizedBodyHtml === 'string' || typeof opts.html === 'string') {
      var parsed = parseDeclarativeDescriptor(typeof opts.sanitizedBodyHtml === 'string' ? opts.sanitizedBodyHtml : opts.html);
      if (!parsed.ok) {
        unregisterComponentInstance(id);
        return makeResult(false, parsed.errorCode || ERROR_CODES.INVALID_PROTOCOL, parsed.message || '组件交互声明更新无效，已释放旧实例');
      }
      nextDescriptor = parsed;
    }

    var ruleChanged = opts.ruleEpoch != null && nextRuleEpoch !== rec.identity.ruleEpoch;
    var revChanged = opts.messageRevision != null && nextMsgRev !== rec.identity.messageRevision;
    var contentChanged = nextContentSig !== rec.identity.contentSignature;

    // 若规则变更或消息版本修订，必须递增值代次以拒收旧版本迟到事件，并清理已不存在或全部重置无效权限
    var nextGen = rec.identity.componentGeneration;
    if (ruleChanged || revChanged) {
      nextGen += 1;
      rec.state.expandedTargets = [];
      rec.state.activeTab = null;
      rec.state.activeSubTab = null;
      rec.state.visible = true;
    } else if (contentChanged) {
      // 内容实质增量微调时（同一修订版本或流式局部演化）：校对目标有效性并清理已消失的目标
      nextGen += 1;
      rec.state.expandedTargets = rec.state.expandedTargets.filter(function(tid) {
        return !!nextDescriptor.targetsMap[tid];
      });
      if (rec.state.activeTab && !nextDescriptor.tabsMap[rec.state.activeTab] && !nextDescriptor.targetsMap[rec.state.activeTab]) {
        rec.state.activeTab = null;
        rec.state.activeSubTab = null;
      }
    }
    // 若仅 styleRevision 更新（全局 CSS 变更）且身份/目标均未变：绝不重置临时状态，也不触发任何交互动作

    rec.descriptor = nextDescriptor;
    rec.identity = Object.freeze({
      scope: rec.identity.scope,
      contextId: rec.identity.contextId,
      contextToken: rec.identity.contextToken,
      conversationId: rec.identity.conversationId,
      messageId: rec.identity.messageId,
      messageRevision: nextMsgRev,
      componentInstanceId: rec.identity.componentInstanceId,
      componentGeneration: nextGen,
      protocolVersion: PROTOCOL_VERSION,
      ruleEpoch: nextRuleEpoch,
      styleRevision: nextStyleRev,
      contentSignature: nextContentSig,
      componentSlotKey: rec.identity.componentSlotKey
    });
    rec.updatedAt = Date.now();

    return makeResult(true, null, null, {
      instanceId: id,
      identity: rec.identity,
      descriptor: rec.descriptor,
      state: cloneRuntimeStateSnapshot(rec),
      statePreserved: !ruleChanged && !revChanged
    });
  }

  function unregisterComponentInstance(instanceId) {
    var id = typeof instanceId === 'string' ? instanceId.trim() : '';
    if (!id) return false;
    var rec = instanceRegistry[id];
    if (!rec) return false;
    rec.disposed = true;
    rec.actionTimestamps = [];
    rec.seenEventIds = [];
    rec.seenEventIdSet = Object.create(null);
    rec.state.expandedTargets = [];
    rec.state.activeTab = null;
    rec.state.activeSubTab = null;
    rec.state.visible = false;
    delete instanceRegistry[id];
    var orderIdx = instanceCreationOrder.indexOf(id);
    if (orderIdx !== -1) instanceCreationOrder.splice(orderIdx, 1);
    return true;
  }

  function disposeInteractionContext(contextId) {
    var cid = String(contextId || '').trim();
    if (!cid) return 0;
    contextTokenSeq += 1;
    contextRegistry[cid] = {
      contextId: cid,
      contextToken: 'ictx_disposed_' + contextTokenSeq,
      disposed: true
    };
    var count = 0;
    var ids = Object.keys(instanceRegistry);
    for (var i = 0; i < ids.length; i++) {
      var rec = instanceRegistry[ids[i]];
      if (rec && rec.identity && rec.identity.contextId === cid) {
        if (unregisterComponentInstance(ids[i])) count += 1;
      }
    }
    return count;
  }

  function disposeConversationInstances(scope, conversationId, contextId) {
    var cleanScope = normalizeStrictScope(scope);
    var conv = String(conversationId || '').trim();
    var ctx = contextId != null ? String(contextId).trim() : '';
    if (!cleanScope || !conv) return 0;

    var count = 0;
    var ids = Object.keys(instanceRegistry);
    for (var i = 0; i < ids.length; i++) {
      var rec = instanceRegistry[ids[i]];
      if (
        rec &&
        rec.identity &&
        rec.identity.scope === cleanScope &&
        rec.identity.conversationId === conv &&
        (!ctx || rec.identity.contextId === ctx)
      ) {
        if (unregisterComponentInstance(ids[i])) count += 1;
      }
    }
    return count;
  }

  function disposeMessageInstances(scope, conversationId, messageId, contextId) {
    var cleanScope = normalizeStrictScope(scope);
    var conv = String(conversationId || '').trim();
    var mid = String(messageId || '').trim();
    var ctx = contextId != null ? String(contextId).trim() : '';
    if (!cleanScope || !mid) return 0;

    var count = 0;
    var ids = Object.keys(instanceRegistry);
    for (var i = 0; i < ids.length; i++) {
      var rec = instanceRegistry[ids[i]];
      if (
        rec &&
        rec.identity &&
        rec.identity.scope === cleanScope &&
        rec.identity.messageId === mid &&
        (!conv || rec.identity.conversationId === conv) &&
        (!ctx || rec.identity.contextId === ctx)
      ) {
        if (unregisterComponentInstance(ids[i])) count += 1;
      }
    }
    return count;
  }

  function disposeScopeInstances(scope) {
    var cleanScope = normalizeStrictScope(scope);
    if (!cleanScope) return 0;
    var count = 0;
    var ids = Object.keys(instanceRegistry);
    for (var i = 0; i < ids.length; i++) {
      var rec = instanceRegistry[ids[i]];
      if (rec && rec.identity && rec.identity.scope === cleanScope) {
        if (unregisterComponentInstance(ids[i])) count += 1;
      }
    }
    return count;
  }

  // ===== 外来窗口消息硬拦截（10.6.1 严禁开放通用 window.postMessage 指令执行） =====
  function verifyExternalMessageEnvelope(messageEvent) {
    return makeResult(
      false,
      ERROR_CODES.ACTION_NOT_ALLOWED,
      '10.6.1 阶段已禁用外部窗口 postMessage 组件交互指令，即使 origin 为 null 也绝不信任',
      {
        originRejected: messageEvent && 'origin' in messageEvent ? String(messageEvent.origin) : null
      }
    );
  }

  // ===== Payload 按动作白名单校验 =====
  function validatePayloadForAction(action, payload) {
    if (payload === null || payload === undefined) {
      return { ok: true, payload: null };
    }
    if (!isPlainSafeObject(payload) || hasPrototypePollutionProp(payload)) {
      return {
        ok: false,
        errorCode: ERROR_CODES.INVALID_PAYLOAD,
        message: 'payload 必须为干净的扁平对象或 null，拒绝原型污染或非普通对象'
      };
    }

    var keys = Object.keys(payload);
    if (keys.length > INTERACTION_LIMITS.MAX_PAYLOAD_KEYS) {
      return {
        ok: false,
        errorCode: ERROR_CODES.RESOURCE_LIMIT_EXCEEDED,
        message: 'payload 字段数量超过安全上限'
      };
    }

    for (var i = 0; i < keys.length; i++) {
      var k = keys[i];
      var v = payload[k];
      if (v !== null && typeof v !== 'string' && typeof v !== 'boolean' && typeof v !== 'number') {
        return {
          ok: false,
          errorCode: ERROR_CODES.INVALID_PAYLOAD,
          message: 'payload 不允许包含嵌套对象、数组或函数字段: ' + k
        };
      }
      if (typeof v === 'string') {
        if (v.length > INTERACTION_LIMITS.MAX_PAYLOAD_STRING_LEN || /[<>]/.test(v) || /(javascript|vbscript):/i.test(v)) {
          return {
            ok: false,
            errorCode: ERROR_CODES.INVALID_PAYLOAD,
            message: 'payload 字符串字段包含禁用字符或超出长度上限: ' + k
          };
        }
      }
      if (typeof v === 'number' && !Number.isFinite(v)) {
        return {
          ok: false,
          errorCode: ERROR_CODES.INVALID_PAYLOAD,
          message: 'payload 数值字段非法: ' + k
        };
      }
    }

    if (action === 'toggle' || action === 'open' || action === 'close') {
      for (var ti = 0; ti < keys.length; ti++) {
        if (keys[ti] !== 'expanded' && keys[ti] !== 'source') {
          return { ok: false, errorCode: ERROR_CODES.INVALID_PAYLOAD, message: '动作 ' + action + ' 仅允许 expanded/source 参数' };
        }
      }
      if (payload.expanded !== undefined && typeof payload.expanded !== 'boolean') {
        return { ok: false, errorCode: ERROR_CODES.INVALID_PAYLOAD, message: 'expanded 参数必须为布尔值' };
      }
      if (payload.source !== undefined && !isSafeIdentifier(String(payload.source), 64)) {
        return { ok: false, errorCode: ERROR_CODES.INVALID_PAYLOAD, message: 'source 参数格式非法' };
      }
      return {
        ok: true,
        payload: Object.freeze({
          expanded: payload.expanded !== undefined ? payload.expanded : undefined,
          source: payload.source !== undefined ? String(payload.source).trim() : undefined
        })
      };
    }

    if (action === 'select-tab') {
      for (var si = 0; si < keys.length; si++) {
        if (keys[si] !== 'tabId' && keys[si] !== 'subTabId' && keys[si] !== 'source') {
          return { ok: false, errorCode: ERROR_CODES.INVALID_PAYLOAD, message: 'select-tab 动作仅允许 tabId/subTabId/source 参数' };
        }
      }
      if (payload.tabId !== undefined && !isSafeIdentifier(String(payload.tabId), INTERACTION_LIMITS.MAX_TARGET_ID_LEN)) {
        return { ok: false, errorCode: ERROR_CODES.INVALID_PAYLOAD, message: 'tabId 参数格式非法' };
      }
      if (payload.subTabId !== undefined && payload.subTabId !== null && !isSafeIdentifier(String(payload.subTabId), INTERACTION_LIMITS.MAX_TARGET_ID_LEN)) {
        return { ok: false, errorCode: ERROR_CODES.INVALID_PAYLOAD, message: 'subTabId 参数格式非法' };
      }
      return {
        ok: true,
        payload: Object.freeze({
          tabId: payload.tabId !== undefined ? String(payload.tabId).trim() : undefined,
          subTabId: payload.subTabId === null ? null : (payload.subTabId !== undefined ? String(payload.subTabId).trim() : undefined),
          source: payload.source !== undefined ? String(payload.source).trim() : undefined
        })
      };
    }

    if (action === 'reset') {
      for (var ri = 0; ri < keys.length; ri++) {
        if (keys[ri] !== 'source') {
          return { ok: false, errorCode: ERROR_CODES.INVALID_PAYLOAD, message: 'reset 动作不允许附加业务参数' };
        }
      }
      return { ok: true, payload: null };
    }

    if (action === 'set-visible') {
      var visClean = {};
      for (var vi = 0; vi < keys.length; vi++) {
        if (keys[vi] === 'visible') {
          if (typeof payload.visible !== 'boolean') {
            return { ok: false, errorCode: ERROR_CODES.INVALID_PAYLOAD, message: 'set-visible.visible 必须是布尔值' };
          }
          visClean.visible = payload.visible;
        } else if (keys[vi] !== 'source') {
          return { ok: false, errorCode: ERROR_CODES.INVALID_PAYLOAD, message: 'set-visible 动作仅允许布尔参数 visible' };
        }
      }
      return { ok: true, payload: Object.keys(visClean).length ? visClean : null };
    }

    if (action === 'expand-all' || action === 'collapse-all' || action === 'minimize' || action === 'restore') {
      for (var ai = 0; ai < keys.length; ai++) {
        if (keys[ai] !== 'source') {
          return { ok: false, errorCode: ERROR_CODES.INVALID_PAYLOAD, message: action + ' 动作不允许附加业务参数' };
        }
      }
      return { ok: true, payload: null };
    }

    return { ok: false, errorCode: ERROR_CODES.ACTION_NOT_ALLOWED, message: '未知动作无法校验参数' };
  }

  // ===== 交互事件结构、来源可信上下文及权限全量校验 =====
  function validateInteractionEvent(eventObj, trustedContext) {
    // 1. 绝不允许仅凭事件本身执行，必须具备应用宿主传入的 trustedContext
    if (!trustedContext || typeof trustedContext !== 'object' || hasPrototypePollutionProp(trustedContext)) {
      return makeResult(false, ERROR_CODES.INVALID_EVENT, '缺少可信宿主上下文 (trustedContext)，拒绝执行交互事件');
    }

    var cleanTrustedScope = normalizeStrictScope(trustedContext.scope);
    if (!cleanTrustedScope) {
      return makeResult(false, ERROR_CODES.INVALID_SCOPE, '可信上下文业务作用域无效');
    }

    // 2. 拒绝 MessageEvent 或带外部 origin 的窗口事件直接充当交互事件
    if (
      typeof global.MessageEvent === 'function' && eventObj instanceof global.MessageEvent ||
      (eventObj && typeof eventObj === 'object' && ('origin' in eventObj || 'source' in eventObj || 'ports' in eventObj))
    ) {
      return verifyExternalMessageEnvelope(eventObj);
    }

    // 3. 基础对象结构与原型污染检查
    if (!isPlainSafeObject(eventObj) || hasPrototypePollutionProp(eventObj)) {
      return makeResult(false, ERROR_CODES.INVALID_EVENT, '交互事件格式非法或检测到受保护属性名');
    }

    // 4. 序列化大小限制检查（先检查限额，防超大恶意负载）
    var serializedBytes = computeSerializedByteLength(eventObj);
    if (!Number.isFinite(serializedBytes) || serializedBytes > INTERACTION_LIMITS.MAX_EVENT_SERIALIZED_BYTES) {
      return makeResult(false, ERROR_CODES.RESOURCE_LIMIT_EXCEEDED, '单事件序列化数据超出安全上限 (' + INTERACTION_LIMITS.MAX_EVENT_SERIALIZED_BYTES + ' bytes)');
    }

    // 5. 拒绝事件中夹带未声明字段（包括拒绝传入 handler / callback / scope 等试图覆写上下文的属性）
    var eventKeys = Object.keys(eventObj);
    for (var ek = 0; ek < eventKeys.length; ek++) {
      var key = eventKeys[ek];
      if (!ALLOWED_EVENT_KEYS[key]) {
        return makeResult(false, ERROR_CODES.INVALID_EVENT, '交互事件包含未声明或受禁止字段: ' + key);
      }
    }

    // 6. 协议版本校验
    if (eventObj.protocolVersion !== PROTOCOL_VERSION) {
      return makeResult(false, ERROR_CODES.INVALID_PROTOCOL, '交互协议版本不受支持: ' + String(eventObj.protocolVersion));
    }

    // 7. eventId / componentInstanceId / componentGeneration 基础格式校验
    var eventId = typeof eventObj.eventId === 'string' ? eventObj.eventId.trim() : '';
    if (!eventId || !isSafeIdentifier(eventId, INTERACTION_LIMITS.MAX_EVENT_ID_LEN)) {
      return makeResult(false, ERROR_CODES.INVALID_EVENT, 'eventId 缺失或格式非法');
    }

    var compId = typeof eventObj.componentInstanceId === 'string' ? eventObj.componentInstanceId.trim() : '';
    if (!compId || !isSafeIdentifier(compId, 128)) {
      return makeResult(false, ERROR_CODES.INVALID_EVENT, 'componentInstanceId 缺失或格式非法');
    }

    if (typeof eventObj.componentGeneration !== 'number' || !Number.isInteger(eventObj.componentGeneration) || eventObj.componentGeneration < 1) {
      return makeResult(false, ERROR_CODES.INVALID_EVENT, 'componentGeneration 必须为正整数');
    }

    // 8. 动作白名单与预留状态校验
    var rawAction = typeof eventObj.action === 'string' ? eventObj.action.trim() : '';
    if (!isSafeActionToken(rawAction)) {
      return makeResult(false, ERROR_CODES.ACTION_NOT_ALLOWED, '非法的交互动作标识');
    }
    if (RESERVED_ACTIONS[rawAction]) {
      return makeResult(false, ERROR_CODES.ACTION_NOT_IMPLEMENTED, '交互动作 [' + rawAction + '] 当前阶段仅作协议预留，尚未实现');
    }
    var actionSpec = SUPPORTED_ACTIONS[rawAction];
    if (!actionSpec) {
      return makeResult(false, ERROR_CODES.ACTION_NOT_ALLOWED, '未知或禁止的交互动作: ' + rawAction);
    }

    // 9. 实例存在性与宿主上下文全维度一致性校验（严防伪造/跨业务/跨会话/陈旧版本或上下文）
    var rec = instanceRegistry[compId];
    if (!rec || rec.disposed) {
      return makeResult(false, ERROR_CODES.INSTANCE_NOT_FOUND, '目标组件交互实例不存在或已释放');
    }

    var idMeta = rec.identity;
    if (idMeta.scope !== cleanTrustedScope) {
      return makeResult(false, ERROR_CODES.STALE_INSTANCE, '组件实例业务作用域与当前可信上下文不匹配');
    }
    if (trustedContext.contextId && String(trustedContext.contextId).trim() !== idMeta.contextId) {
      return makeResult(false, ERROR_CODES.STALE_INSTANCE, '组件实例展示上下文不匹配');
    }
    if (trustedContext.contextToken && String(trustedContext.contextToken).trim() !== idMeta.contextToken) {
      return makeResult(false, ERROR_CODES.STALE_INSTANCE, '组件上下文令牌已失效或不一致');
    }
    if (!getContextEntryIfActive(idMeta.contextId, idMeta.contextToken)) {
      return makeResult(false, ERROR_CODES.STALE_INSTANCE, '所属展示上下文已销毁');
    }
    if (trustedContext.conversationId && String(trustedContext.conversationId).trim() !== idMeta.conversationId) {
      return makeResult(false, ERROR_CODES.STALE_INSTANCE, '组件所属会话已变更');
    }
    if (trustedContext.messageId && String(trustedContext.messageId).trim() !== idMeta.messageId) {
      return makeResult(false, ERROR_CODES.STALE_INSTANCE, '组件所属消息 ID 不一致');
    }
    if (trustedContext.messageRevision != null && idMeta.messageRevision && String(trustedContext.messageRevision).trim() !== idMeta.messageRevision) {
      return makeResult(false, ERROR_CODES.STALE_INSTANCE, '组件消息版本已变更，拒绝陈旧交互事件');
    }
    if (eventObj.componentGeneration !== idMeta.componentGeneration) {
      return makeResult(false, ERROR_CODES.STALE_INSTANCE, '组件代次已过期（期望 ' + idMeta.componentGeneration + '，收到 ' + eventObj.componentGeneration + '）');
    }

    // 10. 重复 eventId 拦截
    if (rec.seenEventIdSet[eventId]) {
      return makeResult(false, ERROR_CODES.INVALID_EVENT, '检测到重复事件 ID，已防重放拦截');
    }

    // 11. 目标标识与作用域归属校验（目标只允许在当前组件的受控目标范围解析）
    var targetVal = eventObj.target == null ? null : String(eventObj.target).trim();
    if (targetVal !== null && targetVal !== '') {
      if (!isSafeIdentifier(targetVal, INTERACTION_LIMITS.MAX_TARGET_ID_LEN)) {
        return makeResult(false, ERROR_CODES.INVALID_EVENT, 'target 目标标识格式非法或超出 128 字符上限');
      }
    } else {
      targetVal = null;
    }

    // 12. Payload 按动作类型校验
    var payloadCheck = validatePayloadForAction(rawAction, eventObj.payload);
    if (!payloadCheck.ok) {
      return makeResult(false, payloadCheck.errorCode, payloadCheck.message);
    }

    var resolvedTabId = null;
    if (rawAction === 'select-tab') {
      resolvedTabId = (payloadCheck.payload && payloadCheck.payload.tabId) || targetVal;
      if (!resolvedTabId) {
        return makeResult(false, ERROR_CODES.TARGET_NOT_FOUND, 'select-tab 动作缺少目标标签页标识');
      }
      var hasTabInScope = !!(rec.descriptor.tabsMap[resolvedTabId] || rec.descriptor.targetsMap[resolvedTabId]);
      if (!hasTabInScope) {
        return makeResult(false, isDeclaredInOtherInstance(compId, resolvedTabId) ? ERROR_CODES.TARGET_OUT_OF_SCOPE : ERROR_CODES.TARGET_NOT_FOUND, '目标标签页不属于当前组件实例');
      }
    } else if (actionSpec.requiresTarget) {
      if (!targetVal) {
        return makeResult(false, ERROR_CODES.TARGET_NOT_FOUND, '交互动作 [' + rawAction + '] 缺少 target 标识');
      }
      if (!rec.descriptor.targetsMap[targetVal]) {
        return makeResult(false, isDeclaredInOtherInstance(compId, targetVal) ? ERROR_CODES.TARGET_OUT_OF_SCOPE : ERROR_CODES.TARGET_NOT_FOUND, '目标标识不属于当前组件声明式范围: ' + targetVal);
      }
    } else if (targetVal && !rec.descriptor.targetsMap[targetVal]) {
      return makeResult(false, isDeclaredInOtherInstance(compId, targetVal) ? ERROR_CODES.TARGET_OUT_OF_SCOPE : ERROR_CODES.TARGET_NOT_FOUND, '目标标识超出当前组件受控范围');
    }

    return makeResult(true, null, null, {
      validatedEvent: Object.freeze({
        protocolVersion: PROTOCOL_VERSION,
        eventId: eventId,
        componentInstanceId: compId,
        componentGeneration: eventObj.componentGeneration,
        action: rawAction,
        target: targetVal,
        tabId: resolvedTabId,
        payload: payloadCheck.payload
      }),
      instanceRecord: rec
    });
  }

  function isDeclaredInOtherInstance(currentCompId, targetId) {
    if (!targetId) return false;
    var ids = Object.keys(instanceRegistry);
    for (var i = 0; i < ids.length; i++) {
      var id = ids[i];
      if (id === currentCompId) continue;
      var other = instanceRegistry[id];
      if (other && !other.disposed && other.descriptor && (other.descriptor.targetsMap[targetId] || other.descriptor.tabsMap[targetId])) {
        return true;
      }
    }
    return false;
  }

  // ===== 执行受控动作（仅修改当前组件临时内存状态，绝不触及原文/DB/记忆/AI 配置） =====
  function dispatchComponentAction(eventObj, trustedContext) {
    var check = validateInteractionEvent(eventObj, trustedContext);
    if (!check.ok) {
      return makeResult(false, check.errorCode, check.message);
    }

    var ev = check.validatedEvent;
    var rec = check.instanceRecord;
    if (!rec || rec.disposed) {
      return makeResult(false, ERROR_CODES.INSTANCE_NOT_FOUND, '组件交互实例不存在或已释放');
    }

    // 速率限制校验（单组件每秒最多 MAX_ACTIONS_PER_SECOND 次）
    var now = Date.now();
    var windowStart = now - INTERACTION_LIMITS.RATE_WINDOW_MS;
    var recent = [];
    for (var tsIdx = 0; tsIdx < rec.actionTimestamps.length; tsIdx++) {
      if (rec.actionTimestamps[tsIdx] > windowStart) {
        recent.push(rec.actionTimestamps[tsIdx]);
      }
    }
    if (recent.length >= INTERACTION_LIMITS.MAX_ACTIONS_PER_SECOND) {
      rec.actionTimestamps = recent;
      return makeResult(false, ERROR_CODES.RATE_LIMITED, '单组件交互频率超出限制（每秒最多 ' + INTERACTION_LIMITS.MAX_ACTIONS_PER_SECOND + ' 次）');
    }

    // 计算并检查状态项容量上限（防恶意组件无限堆积临时状态项）
    var nextExpanded = rec.state.expandedTargets.slice();
    var nextTab = rec.state.activeTab;
    var nextSubTab = rec.state.activeSubTab != null ? rec.state.activeSubTab : null;
    var nextVisible = rec.state.visible;
    var nextMinimized = !!rec.state.minimized;

    if (ev.action === 'toggle') {
      var tIdx = nextExpanded.indexOf(ev.target);
      var wantOpen = (ev.payload && typeof ev.payload.expanded === 'boolean') ? ev.payload.expanded : (tIdx === -1);
      if (wantOpen && tIdx === -1) {
        nextExpanded.push(ev.target);
      } else if (!wantOpen && tIdx !== -1) {
        nextExpanded.splice(tIdx, 1);
      }
    } else if (ev.action === 'open') {
      if (nextExpanded.indexOf(ev.target) === -1) {
        nextExpanded.push(ev.target);
      }
      nextVisible = true;
    } else if (ev.action === 'close') {
      var cIdx = nextExpanded.indexOf(ev.target);
      if (cIdx !== -1) {
        nextExpanded.splice(cIdx, 1);
      }
    } else if (ev.action === 'select-tab') {
      var hasExplicitSubTab = !!(ev.payload && ev.payload.subTabId !== undefined);
      if (hasExplicitSubTab) {
        nextSubTab = ev.payload.subTabId;
      } else if (ev.tabId !== nextTab) {
        nextSubTab = null;
      }
      nextTab = ev.tabId;
    } else if (ev.action === 'reset') {
      nextExpanded = rec.initialState.expandedTargets.slice();
      nextTab = rec.initialState.activeTab;
      nextSubTab = rec.initialState.activeSubTab != null ? rec.initialState.activeSubTab : null;
      nextVisible = rec.initialState.visible;
      nextMinimized = false;
    } else if (ev.action === 'minimize') {
      nextMinimized = true;
    } else if (ev.action === 'restore') {
      nextMinimized = false;
    } else if (ev.action === 'expand-all') {
      var allTargets = rec.descriptor && Array.isArray(rec.descriptor.targets)
        ? rec.descriptor.targets.map(function(t) { return typeof t === 'string' ? t : (t && t.id); }).filter(Boolean)
        : (rec.descriptor && Array.isArray(rec.descriptor.controlledTargets) ? rec.descriptor.controlledTargets.slice()
        : (rec.descriptor && rec.descriptor.targetsMap ? Object.keys(rec.descriptor.targetsMap) : []));
      nextExpanded = allTargets.slice(0, INTERACTION_LIMITS.MAX_TARGETS_PER_COMPONENT);
    } else if (ev.action === 'collapse-all') {
      nextExpanded = [];
    } else if (ev.action === 'set-visible') {
      if (ev.payload && typeof ev.payload.visible === 'boolean') {
        nextVisible = ev.payload.visible;
      } else {
        nextVisible = !nextVisible;
      }
    }

    var projectedStateItems = nextExpanded.length + (nextTab !== null ? 1 : 0) + (nextSubTab !== null ? 1 : 0) + 1;
    if (projectedStateItems > INTERACTION_LIMITS.MAX_STATE_ITEMS_PER_COMPONENT) {
      return makeResult(false, ERROR_CODES.RESOURCE_LIMIT_EXCEEDED, '单组件交互状态项数量超出上限 (' + INTERACTION_LIMITS.MAX_STATE_ITEMS_PER_COMPONENT + ')');
    }

    // 通过所有校验后原子提交状态、频率窗口与已处理事件防重放记录
    recent.push(now);
    rec.actionTimestamps = recent;

    rec.seenEventIdSet[ev.eventId] = true;
    rec.seenEventIds.push(ev.eventId);
    while (rec.seenEventIds.length > INTERACTION_LIMITS.MAX_SEEN_EVENTS_PER_INSTANCE) {
      var droppedId = rec.seenEventIds.shift();
      if (droppedId) delete rec.seenEventIdSet[droppedId];
    }

    rec.state.expandedTargets = nextExpanded;
    rec.state.activeTab = nextTab;
    rec.state.activeSubTab = nextSubTab;
    rec.state.visible = nextVisible;
    rec.state.minimized = nextMinimized;
    rec.updatedAt = now;

    return makeResult(true, null, null, {
      action: ev.action,
      eventId: ev.eventId,
      componentInstanceId: ev.componentInstanceId,
      state: cloneRuntimeStateSnapshot(rec)
    });
  }

  function getComponentInteractionState(instanceId) {
    var id = typeof instanceId === 'string' ? instanceId.trim() : '';
    var rec = instanceRegistry[id];
    if (!rec || rec.disposed) return null;
    return cloneRuntimeStateSnapshot(rec);
  }

  function getComponentInstance(instanceId) {
    var id = typeof instanceId === 'string' ? instanceId.trim() : '';
    var rec = instanceRegistry[id];
    if (!rec || rec.disposed) return null;
    return Object.freeze({
      identity: rec.identity,
      descriptor: rec.descriptor,
      state: cloneRuntimeStateSnapshot(rec)
    });
  }

  function getActionRegistrySnapshot() {
    return Object.freeze({
      protocolVersion: PROTOCOL_VERSION,
      supportedActions: Object.keys(SUPPORTED_ACTIONS),
      reservedActions: Object.keys(RESERVED_ACTIONS),
      mutable: false
    });
  }

  function getRuntimeStateSnapshot() {
    var ids = Object.keys(instanceRegistry);
    var byScope = { zhiyu: 0, dream: 0 };
    for (var i = 0; i < ids.length; i++) {
      var rec = instanceRegistry[ids[i]];
      if (rec && !rec.disposed && rec.identity) {
        if (rec.identity.scope === 'zhiyu') byScope.zhiyu += 1;
        else if (rec.identity.scope === 'dream') byScope.dream += 1;
      }
    }
    return Object.freeze({
      version: INTERACTION_MODULE_VERSION,
      protocolVersion: PROTOCOL_VERSION,
      activeInstanceCount: ids.length,
      scopeCounts: Object.freeze(byScope),
      contextCount: Object.keys(contextRegistry).length
    });
  }

  // ===== 独立开发测试验证入口（纯内存虚构组件与固定动作序列，不改侧边栏、不写规则库、无聊天 UI） =====
  function runDevProtocolVerification() {
    var fixtureHtml =
      '<div class="dev-fixture-panel" data-aiw-component-id="fixture-root">' +
        '<div data-aiw-action="toggle" data-aiw-target="memory-panel">查看记忆</div>' +
        '<div data-aiw-component-id="memory-panel">临时记忆面板</div>' +
        '<div data-aiw-action="select-tab" data-aiw-tab="tab-overview">概览</div>' +
      '</div>';

    var devContextId = 'dev_interaction_selftest_ctx';
    var reg = registerComponentInstance({
      scope: 'zhiyu',
      contextId: devContextId,
      conversationId: 'dev_selftest_conv',
      messageId: 'dev_selftest_msg',
      messageRevision: 'rev_dev_1',
      html: fixtureHtml
    });
    if (!reg.ok) {
      return { ok: false, step: 'register', result: reg };
    }

    var trustedCtx = Object.freeze({
      scope: 'zhiyu',
      contextId: reg.identity.contextId,
      contextToken: reg.identity.contextToken,
      conversationId: reg.identity.conversationId,
      messageId: reg.identity.messageId,
      messageRevision: reg.identity.messageRevision
    });

    var openRes = dispatchComponentAction({
      protocolVersion: PROTOCOL_VERSION,
      eventId: 'dev_ev_open',
      componentInstanceId: reg.instanceId,
      componentGeneration: reg.identity.componentGeneration,
      action: 'open',
      target: 'memory-panel',
      payload: null
    }, trustedCtx);

    var closeRes = dispatchComponentAction({
      protocolVersion: PROTOCOL_VERSION,
      eventId: 'dev_ev_close',
      componentInstanceId: reg.instanceId,
      componentGeneration: reg.identity.componentGeneration,
      action: 'close',
      target: 'memory-panel',
      payload: null
    }, trustedCtx);

    var tabRes = dispatchComponentAction({
      protocolVersion: PROTOCOL_VERSION,
      eventId: 'dev_ev_tab',
      componentInstanceId: reg.instanceId,
      componentGeneration: reg.identity.componentGeneration,
      action: 'select-tab',
      target: null,
      payload: { tabId: 'tab-overview' }
    }, trustedCtx);

    var badActionRes = dispatchComponentAction({
      protocolVersion: PROTOCOL_VERSION,
      eventId: 'dev_ev_bad',
      componentInstanceId: reg.instanceId,
      componentGeneration: reg.identity.componentGeneration,
      action: 'execute-js',
      target: 'memory-panel',
      payload: null
    }, trustedCtx);

    var disposedOk = unregisterComponentInstance(reg.instanceId);
    var lateEventRes = dispatchComponentAction({
      protocolVersion: PROTOCOL_VERSION,
      eventId: 'dev_ev_late',
      componentInstanceId: reg.instanceId,
      componentGeneration: reg.identity.componentGeneration,
      action: 'toggle',
      target: 'memory-panel',
      payload: null
    }, trustedCtx);
    disposeInteractionContext(devContextId);

    var allPassed = !!(
      reg.ok &&
      openRes.ok && openRes.state.expandedTargets.indexOf('memory-panel') !== -1 &&
      closeRes.ok && closeRes.state.expandedTargets.indexOf('memory-panel') === -1 &&
      tabRes.ok && tabRes.state.activeTab === 'tab-overview' &&
      !badActionRes.ok && badActionRes.errorCode === ERROR_CODES.ACTION_NOT_ALLOWED &&
      disposedOk &&
      !lateEventRes.ok && lateEventRes.errorCode === ERROR_CODES.INSTANCE_NOT_FOUND
    );

    return Object.freeze({
      ok: allPassed,
      steps: Object.freeze({
        register: reg.ok,
        open: openRes.ok,
        close: closeRes.ok,
        selectTab: tabRes.ok,
        rejectIllegalAction: !badActionRes.ok && badActionRes.errorCode === ERROR_CODES.ACTION_NOT_ALLOWED,
        disposed: disposedOk,
        rejectLateEvent: !lateEventRes.ok && lateEventRes.errorCode === ERROR_CODES.INSTANCE_NOT_FOUND
      })
    });
  }


  function detectUnsupportedScriptNotice(rawText) {
    var s = typeof rawText === 'string' ? rawText : '';
    if (!s) return { hasUnsupportedScript: false, findings: [], message: '', migrationExamples: [] };
    var findings = [];
    if (/<script\b/i.test(s)) findings.push('script_tag');
    if (/\bon[a-z]+\s*=/i.test(s)) findings.push('inline_event_handler');
    if (/\beval\s*\(/i.test(s)) findings.push('eval_call');
    if (/\bnew\s+Function\b/i.test(s)) findings.push('new_function');
    if (/javascript\s*:/i.test(s)) findings.push('javascript_url');
    if (findings.length === 0) {
      return { hasUnsupportedScript: false, findings: [], message: '', migrationExamples: [] };
    }
    return {
      hasUnsupportedScript: true,
      findings: findings,
      message: '当前正则组件不支持直接执行 JavaScript，请使用声明式交互属性实现按钮、标签页及悬浮面板。',
      migrationExamples: [
        { legacy: 'onclick="toggle()"', declarative: 'data-aiw-action="toggle" data-aiw-target="panel-1"' },
        { legacy: 'onclick="switchTab(2)"', declarative: 'data-aiw-action="select-tab" data-aiw-tab="tab-2"' },
        { legacy: 'onclick="openFloat()"', declarative: 'data-aiw-floating="panel" data-aiw-component-id="role-panel"' }
      ]
    };
  }

  global.AiWorkspaceRegexInteraction = {
    INTERACTION_MODULE_VERSION: INTERACTION_MODULE_VERSION,
    PROTOCOL_VERSION: PROTOCOL_VERSION,
    ERROR_CODES: ERROR_CODES,
    INTERACTION_LIMITS: INTERACTION_LIMITS,
    DECLARATIVE_ATTRS: DECLARATIVE_ATTRS,
    ALLOWED_DECLARATIVE_ATTR_LIST: ALLOWED_DECLARATIVE_ATTR_LIST,
    SUPPORTED_ACTIONS: SUPPORTED_ACTIONS,
    RESERVED_ACTIONS: RESERVED_ACTIONS,
    parseDeclarativeDescriptor: parseDeclarativeDescriptor,
    registerComponentInstance: registerComponentInstance,
    syncComponentInstance: syncComponentInstance,
    unregisterComponentInstance: unregisterComponentInstance,
    validateInteractionEvent: validateInteractionEvent,
    dispatchComponentAction: dispatchComponentAction,
    getComponentInteractionState: getComponentInteractionState,
    getComponentInstance: getComponentInstance,
    disposeInteractionContext: disposeInteractionContext,
    disposeConversationInstances: disposeConversationInstances,
    disposeMessageInstances: disposeMessageInstances,
    disposeScopeInstances: disposeScopeInstances,
    verifyExternalMessageEnvelope: verifyExternalMessageEnvelope,
    getActionRegistrySnapshot: getActionRegistrySnapshot,
    getRuntimeStateSnapshot: getRuntimeStateSnapshot,
    runDevProtocolVerification: runDevProtocolVerification,
    detectUnsupportedScriptNotice: detectUnsupportedScriptNotice
  };
})(typeof window !== 'undefined' ? window : globalThis);
