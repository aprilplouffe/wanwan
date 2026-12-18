import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import path from 'node:path';

const ROOT = process.cwd();

function createMockClassList() {
  const set = new Set();
  return {
    add(...names) { names.forEach(n => n && set.add(n)); },
    remove(...names) { names.forEach(n => set.delete(n)); },
    toggle(name, force) {
      if (force === undefined) {
        if (set.has(name)) { set.delete(name); return false; }
        set.add(name); return true;
      }
      if (force) set.add(name); else set.delete(name);
      return Boolean(force);
    },
    contains(name) { return set.has(name); }
  };
}

function createMockElement(tagName = 'div') {
  const attrs = new Map();
  const listeners = new Map();
  const children = [];
  const el = {
    tagName: String(tagName).toUpperCase(),
    className: '',
    classList: createMockClassList(),
    style: {},
    hidden: false,
    textContent: '',
    srcdoc: '',
    parentNode: null,
    children,
    setAttribute(k, v) { attrs.set(k, String(v)); },
    getAttribute(k) { return attrs.has(k) ? attrs.get(k) : null; },
    appendChild(child) {
      if (!child) return child;
      child.parentNode = el;
      children.push(child);
      return child;
    },
    removeChild(child) {
      const idx = children.indexOf(child);
      if (idx !== -1) children.splice(idx, 1);
      if (child) child.parentNode = null;
      return child;
    },
    addEventListener(type, fn) {
      if (!listeners.has(type)) listeners.set(type, []);
      listeners.get(type).push(fn);
    },
    removeEventListener(type, fn) {
      const arr = listeners.get(type);
      if (!arr) return;
      const idx = arr.indexOf(fn);
      if (idx !== -1) arr.splice(idx, 1);
    },
    dispatchEvent(evt) {
      const arr = (listeners.get(evt.type) || []).slice();
      for (const fn of arr) fn(evt);
    },
    setPointerCapture() { el._captured = true; },
    releasePointerCapture() { el._captured = false; },
    focus() { el._focused = true; },
    getBoundingClientRect() {
      return el._rect || { left: 0, top: 0, width: 390, height: 640 };
    },
    querySelector(sel) {
      if (sel.startsWith('[data-aiw-floating-id="')) {
        const id = sel.slice('[data-aiw-floating-id="'.length, -2);
        return findDesc(el, c => c.getAttribute('data-aiw-floating-id') === id);
      }
      return null;
    }
  };
  return el;
}

function findDesc(root, pred) {
  for (const c of root.children) {
    if (pred(c)) return c;
    const hit = findDesc(c, pred);
    if (hit) return hit;
  }
  return null;
}

function createSandbox(opts = {}) {
  const docListeners = new Map();
  const winListeners = new Map();
  const document = {
    createElement: (tag) => createMockElement(tag),
    addEventListener(type, fn) {
      if (!docListeners.has(type)) docListeners.set(type, []);
      docListeners.get(type).push(fn);
    },
    removeEventListener(type, fn) {
      const arr = docListeners.get(type);
      if (!arr) return;
      const idx = arr.indexOf(fn);
      if (idx !== -1) arr.splice(idx, 1);
    },
    dispatchKey(key) {
      for (const fn of (docListeners.get('keydown') || []).slice()) {
        fn({ key });
      }
    }
  };

  const sandbox = {
    console,
    document,
    innerHeight: opts.innerHeight || 844,
    visualViewport: opts.visualViewport || { height: opts.innerHeight || 844, offsetTop: 0 },
    setTimeout,
    clearTimeout,
    addEventListener(type, fn) {
      if (!winListeners.has(type)) winListeners.set(type, []);
      winListeners.get(type).push(fn);
    },
    removeEventListener(type, fn) {
      const arr = winListeners.get(type);
      if (!arr) return;
      const idx = arr.indexOf(fn);
      if (idx !== -1) arr.splice(idx, 1);
    },
    dispatchResize() {
      for (const fn of (winListeners.get('resize') || []).slice()) fn();
    },
    AiWorkspaceRegexRenderer: {
      isChatRegexEnabled: (scope) => Boolean(opts.enabledScopes && opts.enabledScopes[scope]),
      getChatRegexFlags: () => ({ zhiyu: Boolean(opts.enabledScopes?.zhiyu), dream: Boolean(opts.enabledScopes?.dream) })
    },
    Math,
    Object,
    Array,
    Number,
    String,
    Boolean,
    RegExp,
    Date,
    WeakMap,
    Map,
    Set
  };
  sandbox.window = sandbox;
  sandbox.globalThis = sandbox;

  const ctx = vm.createContext(sandbox);
  for (const rel of [
    'js/ai-workspace-regex-interaction.js',
    'js/ai-workspace-regex-components.js',
    'js/ai-workspace-regex-floating.js'
  ]) {
    const code = fs.readFileSync(path.join(ROOT, rel), 'utf8');
    vm.runInContext(code, ctx, { filename: rel });
  }
  return {
    sandbox,
    document,
    floating: sandbox.AiWorkspaceRegexFloating,
    interaction: sandbox.AiWorkspaceRegexInteraction,
    components: sandbox.AiWorkspaceRegexComponents,
    winListeners,
    docListeners
  };
}

const VALID_PANEL_HTML = (id = 'character-status', extraAttrs = '', body = '<div class="status-content">当前心情：期待</div>') =>
  `<div data-aiw-floating="panel" data-aiw-component-id="${id}" data-aiw-title="角色状态" data-aiw-icon="heart" ${extraAttrs}>${body}</div>`;

test('1-5: 合法注册、非法拒绝、默认关闭、打开关闭与最小化恢复', () => {
  const { floating } = createSandbox({ enabledScopes: { zhiyu: true } });
  const host = createMockElement('div');

  const reg = floating.registerFloatingComponent({
    scope: 'zhiyu', hostContainer: host, conversationId: 'c1', messageId: 'm1',
    html: VALID_PANEL_HTML('status-1')
  });
  assert.equal(reg.ok, true);
  assert.equal(reg.state.panelOpen, false);
  assert.equal(reg.state.minimized, false);

  const openRes = floating.dispatchFloatingAction(reg.floatingId, 'open', { scope: 'zhiyu' });
  assert.equal(openRes.ok, true);
  assert.equal(openRes.state.panelOpen, true);
  assert.equal(floating.getFloatingState(reg.floatingId).hasIframe, true);

  const minRes = floating.dispatchFloatingAction(reg.floatingId, 'minimize', { scope: 'zhiyu' });
  assert.equal(minRes.state.minimized, true);
  assert.equal(floating.getFloatingState(reg.floatingId).hasIframe, false);

  const restoreRes = floating.dispatchFloatingAction(reg.floatingId, 'restore', { scope: 'zhiyu' });
  assert.equal(restoreRes.state.panelOpen, true);
  assert.equal(restoreRes.state.minimized, false);

  const closeRes = floating.dispatchFloatingAction(reg.floatingId, 'close', { scope: 'zhiyu' });
  assert.equal(closeRes.state.panelOpen, false);

  const bad = floating.parseFloatingDescriptor('<div data-aiw-floating="modal" data-aiw-component-id="x">bad</div>');
  assert.equal(bad.ok, false);
  const badOn = floating.parseFloatingDescriptor('<div data-aiw-floating="panel" data-aiw-component-id="x" onclick="alert(1)">bad</div>');
  assert.equal(badOn.ok, false);
});

test('6-7: 合法外观参数与非法颜色/尺寸/图标拒绝', () => {
  const { floating } = createSandbox();
  const ok = floating.validateAppearance({ icon: 'sparkles', side: 'left', size: 'lg', color: '#db2777' });
  assert.equal(ok.ok, true);
  assert.equal(ok.appearance.sizePx, 56);
  assert.equal(ok.appearance.side, 'left');

  const bad = floating.validateAppearance({
    icon: '<svg></svg>',
    side: 'middle',
    size: '999px',
    color: 'url(javascript:alert(1))'
  });
  assert.equal(bad.ok, false);
  assert.equal(bad.rejected.length, 4);
  assert.equal(bad.appearance.icon, 'sparkles');
  assert.equal(bad.appearance.size, 'md');
});

test('8-12: 拖动与点击区分、边界约束、边缘吸附、pointercancel 与窗口缩放', () => {
  const { floating, sandbox } = createSandbox({ enabledScopes: { zhiyu: true } });
  const host = createMockElement('div');
  host._rect = { left: 0, top: 0, width: 400, height: 600 };

  const reg = floating.registerFloatingComponent({
    scope: 'zhiyu', hostContainer: host, conversationId: 'c1', messageId: 'm1',
    html: VALID_PANEL_HTML('drag-ball')
  });
  const layer = host.children[0];
  const ball = layer.children[0];

  // 大幅拖动向左边缘吸附，不应误打开面板
  ball.dispatchEvent({ type: 'pointerdown', pointerId: 1, clientX: 380, clientY: 300 });
  ball.dispatchEvent({ type: 'pointermove', pointerId: 1, clientX: 40, clientY: 20, preventDefault() {} });
  ball.dispatchEvent({ type: 'pointerup', pointerId: 1, clientX: 40, clientY: 20 });
  const stAfterDrag = floating.getFloatingState(reg.floatingId);
  assert.equal(stAfterDrag.side, 'left');
  assert.equal(stAfterDrag.panelOpen, false);
  assert.ok(stAfterDrag.verticalRatio >= 0.08 && stAfterDrag.verticalRatio <= 0.92);

  // pointercancel 应安全释放拖动捕获并维持有效状态
  ball.dispatchEvent({ type: 'pointerdown', pointerId: 2, clientX: 20, clientY: 100 });
  ball.dispatchEvent({ type: 'pointermove', pointerId: 2, clientX: 200, clientY: 150, preventDefault() {} });
  ball.dispatchEvent({ type: 'pointercancel', pointerId: 2 });
  assert.equal(ball._captured, false);

  // 窗口缩放触发位置重算
  host._rect = { left: 0, top: 0, width: 320, height: 500 };
  sandbox.dispatchResize();
  assert.ok(parseInt(ball.style.top, 10) >= 12);
});

test('13-15: 同实例重复渲染去重、同槽位更新与删除来源回退', () => {
  const { floating } = createSandbox({ enabledScopes: { zhiyu: true } });
  const host = createMockElement('div');

  const r1 = floating.registerFloatingComponent({
    scope: 'zhiyu', hostContainer: host, conversationId: 'c1', messageId: 'm1',
    componentInstanceId: 'inst_1', messageOrder: 1,
    html: VALID_PANEL_HTML('slot-a', 'data-aiw-slot="status-slot"', '<div>v1</div>')
  });
  const r1Dup = floating.registerFloatingComponent({
    scope: 'zhiyu', hostContainer: host, conversationId: 'c1', messageId: 'm1',
    componentInstanceId: 'inst_1', messageOrder: 1,
    html: VALID_PANEL_HTML('slot-a', 'data-aiw-slot="status-slot"', '<div>v2</div>')
  });
  assert.equal(r1Dup.updated, true);
  assert.equal(r1Dup.floatingId, r1.floatingId);

  const r2 = floating.registerFloatingComponent({
    scope: 'zhiyu', hostContainer: host, conversationId: 'c1', messageId: 'm2',
    componentInstanceId: 'inst_2', messageOrder: 2,
    html: VALID_PANEL_HTML('slot-a', 'data-aiw-slot="status-slot"', '<div>newer</div>')
  });
  assert.equal(floating.getFloatingState(r1.floatingId).hiddenBySlot, true);
  assert.equal(floating.getFloatingState(r2.floatingId).hiddenBySlot, false);

  // 删除新来源消息后自动回退显示旧有效来源
  floating.disposeByMessage('zhiyu', 'c1', 'm2');
  assert.equal(floating.getFloatingState(r2.floatingId), null);
  assert.equal(floating.getFloatingState(r1.floatingId).hiddenBySlot, false);
});

test('16-17: 最多 4 个活动悬浮入口与单面板打开限制', () => {
  const { floating } = createSandbox({ enabledScopes: { zhiyu: true } });
  const host = createMockElement('div');
  const ids = [];
  for (let i = 1; i <= 4; i++) {
    const r = floating.registerFloatingComponent({
      scope: 'zhiyu', hostContainer: host, conversationId: 'c1', messageId: `m${i}`,
      componentInstanceId: `inst_${i}`,
      html: VALID_PANEL_HTML(`comp-${i}`)
    });
    assert.equal(r.ok, true);
    ids.push(r.floatingId);
  }
  const over = floating.registerFloatingComponent({
    scope: 'zhiyu', hostContainer: host, conversationId: 'c1', messageId: 'm5',
    componentInstanceId: 'inst_5',
    html: VALID_PANEL_HTML('comp-5')
  });
  assert.equal(over.ok, false);
  assert.equal(over.errorCode, 'RESOURCE_LIMIT_EXCEEDED');
  assert.equal(over.fallbackMode, 'static');

  floating.dispatchFloatingAction(ids[0], 'open', { scope: 'zhiyu' });
  assert.equal(floating.getFloatingState(ids[0]).panelOpen, true);
  floating.dispatchFloatingAction(ids[1], 'open', { scope: 'zhiyu' });
  assert.equal(floating.getFloatingState(ids[0]).panelOpen, false);
  assert.equal(floating.getFloatingState(ids[1]).panelOpen, true);
});

test('18: 与 10.6.1/10.6.2 minimize/restore 动作协议联动', () => {
  const { interaction } = createSandbox();
  const snap = interaction.getActionRegistrySnapshot();
  assert.ok(snap.supportedActions.includes('minimize'));
  assert.ok(snap.supportedActions.includes('restore'));
  assert.ok(snap.supportedActions.includes('open'));
  assert.ok(snap.supportedActions.includes('close'));
  assert.ok(snap.supportedActions.includes('toggle'));
  assert.ok(snap.supportedActions.includes('select-tab'));
});

test('19-21: 预览与正式聊天严格隔离', () => {
  const { floating } = createSandbox({ enabledScopes: { zhiyu: false, dream: false } });
  const pvHost = createMockElement('div');
  const pv = floating.registerFloatingComponent({
    scope: 'zhiyu', isPreview: true, hostContainer: pvHost,
    html: VALID_PANEL_HTML('preview-ball')
  });
  assert.equal(pv.ok, true);
  assert.equal(floating.getRuntimeSnapshot().counts.zhiyu, 0);
  assert.equal(floating.getRuntimeSnapshot().counts.preview, 1);
  floating.disposePreviewSession(pvHost);
  assert.equal(floating.getRuntimeSnapshot().counts.preview, 0);
});

test('22-26: 流式未闭合不注册、完整注册、最终移除、ruleEpoch 与 styleRevision 联动', () => {
  const { floating } = createSandbox({ enabledScopes: { zhiyu: true } });
  const host = createMockElement('div');

  const partial = floating.syncStreamSnapshot({
    scope: 'zhiyu', hostContainer: host, conversationId: 'c1', messageId: 'm1',
    isComplete: false, isFinal: false,
    html: '<div data-aiw-floating="panel" data-aiw-component-id="stream-1">'
  });
  assert.equal(partial.ok, false);
  assert.equal(partial.skipped, true);

  const complete = floating.syncStreamSnapshot({
    scope: 'zhiyu', hostContainer: host, conversationId: 'c1', messageId: 'm1',
    isComplete: true, isFinal: false, ruleEpoch: 1, styleRevision: 1,
    html: VALID_PANEL_HTML('stream-1')
  });
  assert.equal(complete.ok, true);

  const styleCount = floating.onStyleRevisionChanged('zhiyu', 2, '.status-content { color: #10b981; }');
  assert.equal(styleCount, 1);
  assert.equal(floating.getFloatingState(complete.floatingId).panelOpen, false);

  const epochRemoved = floating.onRuleEpochChanged('zhiyu', 2);
  assert.equal(epochRemoved, 1);
  assert.equal(floating.getFloatingState(complete.floatingId), null);

  // 最终空结果移除旧实例
  const r2 = floating.syncStreamSnapshot({
    scope: 'zhiyu', hostContainer: host, conversationId: 'c1', messageId: 'm2',
    isComplete: true, isFinal: false, html: VALID_PANEL_HTML('stream-2')
  });
  floating.syncStreamSnapshot({
    scope: 'zhiyu', hostContainer: host, conversationId: 'c1', messageId: 'm2',
    isComplete: true, isFinal: true, html: ''
  });
  assert.equal(floating.getFloatingState(r2.floatingId), null);
});

test('27-35: 双业务隔离、默认关闭、恶意 HTML 净化、iframe 预算、销毁清理及零残留', () => {
  const { floating } = createSandbox({ enabledScopes: { zhiyu: false, dream: false } });
  const zHost = createMockElement('div');
  const dHost = createMockElement('div');

  // 默认双关闭拒绝正式注册
  const blockedZ = floating.registerFloatingComponent({
    scope: 'zhiyu', hostContainer: zHost, conversationId: 'c1', messageId: 'm1',
    html: VALID_PANEL_HTML('same-id')
  });
  const blockedD = floating.registerFloatingComponent({
    scope: 'dream', hostContainer: dHost, conversationId: 'c1', messageId: 'm1',
    html: VALID_PANEL_HTML('same-id')
  });
  assert.equal(blockedZ.errorCode, 'FEATURE_DISABLED');
  assert.equal(blockedD.errorCode, 'FEATURE_DISABLED');

  // 双业务隔离验证
  const env = createSandbox({ enabledScopes: { zhiyu: true, dream: true } });
  const zReg = env.floating.registerFloatingComponent({
    scope: 'zhiyu', hostContainer: zHost, conversationId: 'c1', messageId: 'm1',
    html: VALID_PANEL_HTML('shared', '', '<div>知屿内容<script>alert(1)</script></div>')
  });
  const dReg = env.floating.registerFloatingComponent({
    scope: 'dream', hostContainer: dHost, conversationId: 'c1', messageId: 'm1',
    html: VALID_PANEL_HTML('shared', '', '<div>织梦内容</div>')
  });
  assert.equal(zReg.ok, true);
  assert.equal(dReg.ok, true);
  // 跨业务控制拒绝
  const cross = env.floating.dispatchFloatingAction(zReg.floatingId, 'open', { scope: 'dream' });
  assert.equal(cross.ok, false);
  assert.equal(cross.errorCode, 'STALE_INSTANCE');

  // 恶意 HTML 已净化，iframe 含 sandbox=""
  env.floating.dispatchFloatingAction(zReg.floatingId, 'open', { scope: 'zhiyu' });
  const iframe = zHost.children[0].children[1].children[1].children[0];
  assert.equal(iframe.getAttribute('sandbox'), '');
  assert.equal(iframe.srcdoc.includes('<script>'), false);
  assert.equal(iframe.srcdoc.includes("script-src 'none'"), true);

  // iframe 预算上限
  env.floating.setGlobalIframeCounter(() => 99);
  env.floating.dispatchFloatingAction(dReg.floatingId, 'open', { scope: 'dream' });
  assert.equal(env.floating.getFloatingState(dReg.floatingId).hasIframe, false);
  env.floating.setGlobalIframeCounter(null);

  // 切换业务/销毁清理后无残留
  env.floating.disposeByScope('zhiyu');
  assert.equal(env.floating.getRuntimeSnapshot().counts.zhiyu, 0);
  assert.equal(env.floating.getRuntimeSnapshot().counts.dream, 1);
  env.floating.disposeAll();
  assert.equal(env.floating.getRuntimeSnapshot().counts.dream, 0);
  assert.equal(env.floating.getRuntimeSnapshot().counts.totalIframes, 0);
});
