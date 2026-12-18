// tests/ai-workspace-regex-components.test.mjs
// 知屿 / 织梦正则系统 第十阶段（10.6.2）通用组件按钮、动态层级标签页、展开收起及安全联动自动化测试
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
import { JSDOM } from 'jsdom';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');

function readRepoFile(relPath) {
  return fs.readFileSync(path.join(ROOT_DIR, relPath), 'utf8');
}

function createTestRuntime(options = {}) {
  const dom = new JSDOM('<!DOCTYPE html><html><head></head><body><div id="app"><div id="ai-workspace-page" class="full-page aiw-theme-light"></div></div></body></html>', {
    url: 'http://localhost/',
    runScripts: 'outside-only'
  });

  const configStore = new Map();
  const chatStore = new Map();
  const dreamStore = new Map();
  let memoryTouchCount = 0;

  const dbMock = {
    config: {
      async get(key) { return configStore.get(key); },
      async put(record) {
        configStore.set(record.key, structuredClone(record));
        return record.key;
      },
      async delete(key) { configStore.delete(key); }
    },
    chats: {
      async get(id) { return chatStore.get(id) || null; },
      async put(rec) { chatStore.set(rec.id, structuredClone(rec)); return rec.id; },
      async delete(id) { chatStore.delete(id); },
      toCollection() { return { toArray: async () => Array.from(chatStore.values()).map((x) => structuredClone(x)) }; }
    },
    characters: {
      toCollection() { return { toArray: async () => [] }; }
    },
    memories: {
      where() { memoryTouchCount += 1; return { toArray: async () => [] }; },
      toCollection() { memoryTouchCount += 1; return { toArray: async () => [] }; },
      async get() { memoryTouchCount += 1; return null; },
      async put() { memoryTouchCount += 1; },
      async add() { memoryTouchCount += 1; }
    },
    messages: {
      where() { return { toArray: async () => [] }; }
    },
    dreamStories: {
      async get(id) { memoryTouchCount += 1; return dreamStore.get(id) || null; },
      async put(rec) { memoryTouchCount += 1; dreamStore.set(rec.id, structuredClone(rec)); return rec.id; },
      async delete(id) { memoryTouchCount += 1; dreamStore.delete(id); },
      toCollection() { memoryTouchCount += 1; return { toArray: async () => Array.from(dreamStore.values()).map((x) => structuredClone(x)) }; }
    }
  };

  const workerSource = readRepoFile('js/ai-workspace-regex-worker.js');
  class SimulatedWorker {
    constructor(url) {
      this.url = url;
      this.onmessage = null;
      this.onerror = null;
      this._terminated = false;
      this._pendingTimers = new Set();

      const workerSelf = {
        postMessage: (payload) => {
          if (this._terminated) return;
          const t = setTimeout(() => {
            this._pendingTimers.delete(t);
            if (this._terminated) return;
            if (typeof this.onmessage === 'function') {
              this.onmessage({ data: structuredClone(payload) });
            }
          }, 0);
          this._pendingTimers.add(t);
        }
      };

      const workerCtx = vm.createContext({ self: workerSelf });
      vm.runInContext(workerSource, workerCtx, { filename: 'ai-workspace-regex-worker.js' });
      this._workerSelf = workerSelf;
    }

    postMessage(msg) {
      if (this._terminated) return;
      const cloned = structuredClone(msg);
      if (typeof this._workerSelf.onmessage === 'function') {
        this._workerSelf.onmessage({ data: cloned });
      }
    }

    terminate() {
      if (this._terminated) return;
      this._terminated = true;
      for (const t of this._pendingTimers) {
        clearTimeout(t);
      }
      this._pendingTimers.clear();
    }
  }

  const win = dom.window;
  win.db = dbMock;
  win.Worker = SimulatedWorker;
  win.matchMedia = win.matchMedia || (() => ({
    matches: false,
    addEventListener() {},
    removeEventListener() {},
    addListener() {},
    removeListener() {}
  }));
  win.requestAnimationFrame = (cb) => setTimeout(() => cb(Date.now()), 0);
  win.cancelAnimationFrame = (id) => clearTimeout(id);
  win.toast = () => {};
  win.showToast = win.toast;
  win.URL = win.URL || {};
  win.URL.createObjectURL = () => 'blob:mock-url';
  win.URL.revokeObjectURL = () => {};
  win.openPage = (el) => {
    const app = win.document.getElementById('app') || win.document.body;
    app.appendChild(el);
  };
  win.closePage = (id) => {
    const el = win.document.getElementById(id);
    if (el) el.remove();
  };

  const ctx = dom.getInternalVMContext();
  const scriptOrder = [
    'js/dompurify.min.js',
    'js/ai-workspace-storage.js',
    'js/ai-workspace-ai.js',
    'js/ai-workspace-regex-tools.js',
    'js/ai-workspace-regex-test.js',
    'js/ai-workspace-regex-preview.js',
    'js/ai-workspace-regex-transfer.js',
    'js/ai-workspace-regex-engine.js',
    'js/ai-workspace-regex-message-pipeline.js',
    'js/ai-workspace-regex-renderer.js',
    'js/ai-workspace-regex-stream.js',
    ...(options.skipInteractionModule ? [] : ['js/ai-workspace-regex-interaction.js']),
    ...(options.skipComponentsModule ? [] : ['js/ai-workspace-regex-components.js']),
    'js/ai-workspace-settings.js',
    'js/ai-workspace.js'
  ];

  for (const file of scriptOrder) {
    const code = readRepoFile(file);
    vm.runInContext(code, ctx, { filename: file });
  }

  return {
    dom,
    win,
    getMemoryTouchCount() {
      return memoryTouchCount;
    },
    dispose() {
      dom.window.close();
    }
  };
}

let passedCount = 0;
async function runTest(name, fn) {
  try {
    await fn();
    passedCount += 1;
    console.log(`PASS [${passedCount}] ${name}`);
  } catch (err) {
    console.error(`FAIL ${name}`);
    console.error(err);
    process.exitCode = 1;
    throw err;
  }
}

// =========================================================================
// 1. 通用按钮组件：样式变体、加载态防连击、XSS 安全文本与卸载清理
// =========================================================================
await runTest('1. 通用按钮支持变体、loading 防连击、XSS 安全文本转义与 destroy 清理', async () => {
  const rt = createTestRuntime();
  try {
    const { win } = rt;
    const C = win.AiWorkspaceRegexComponents;
    let clicks = 0;

    const btn = C.createButton({
      label: '<img src=x onerror=alert(1)>查看',
      variant: 'primary',
      size: 'sm',
      touchFriendly: true,
      badge: 5,
      toggleable: true,
      onClick: () => { clicks += 1; }
    });

    win.document.body.appendChild(btn.el);
    assert.equal(btn.el.tagName, 'BUTTON');
    assert.equal(btn.el.type, 'button');
    assert.equal(btn.el.classList.contains('is-primary'), true);
    assert.equal(btn.el.classList.contains('is-sm'), true);
    assert.equal(btn.el.classList.contains('is-touch'), true);
    assert.equal(btn.el.querySelector('img'), null);
    assert.equal(btn.el.querySelector('.aiw-comp-btn-label').textContent, '<img src=x onerror=alert(1)>查看');
    assert.equal(btn.el.querySelector('.aiw-comp-btn-badge').textContent, '5');

    btn.el.click();
    assert.equal(clicks, 1);

    // loading 与 disabled 期间禁止触发点击
    btn.setLoading(true);
    assert.equal(btn.el.disabled, true);
    assert.equal(btn.el.getAttribute('aria-busy'), 'true');
    btn.el.click();
    assert.equal(clicks, 1);

    btn.setLoading(false);
    btn.setActive(true);
    assert.equal(btn.el.getAttribute('aria-pressed'), 'true');
    btn.setDisabled(true);
    btn.el.click();
    assert.equal(clicks, 1);

    btn.destroy();
    assert.equal(btn.el.parentNode, null);
    btn.triggerClick();
    assert.equal(clicks, 1);
  } finally {
    rt.dispose();
  }
});

// =========================================================================
// 2. 通用标签页：单层平铺、键盘导航与空状态渲染
// =========================================================================
await runTest('2. 通用标签页支持单层平铺切换、键盘导航与空数据兜底状态', async () => {
  const rt = createTestRuntime();
  try {
    const { win } = rt;
    const C = win.AiWorkspaceRegexComponents;
    const changes = [];

    const tabs = C.createTabs({
      tabs: [
        { id: 'overview', label: '总览', count: 3, renderPanel: ({ panelEl }) => { panelEl.textContent = '总览内容'; } },
        { id: 'details', label: '明细', count: 0 },
        { id: 'locked', label: '禁用项', disabled: true }
      ],
      emptyPanelTitle: '该分组没有数据',
      onChange: (ev) => changes.push(ev)
    });
    win.document.body.appendChild(tabs.el);

    assert.equal(tabs.getState().activeTabId, 'overview');
    assert.equal(tabs.subFilterEl.hidden, true);
    assert.equal(tabs.panelEl.textContent, '总览内容');

    // 点击禁用标签不会切换
    const allBtns = tabs.primaryListEl.querySelectorAll('[role="tab"]');
    assert.equal(allBtns.length, 3);
    allBtns[2].click();
    assert.equal(tabs.getState().activeTabId, 'overview');

    // 键盘 ArrowRight 切换至明细，并展示默认空状态
    allBtns[0].dispatchEvent(new win.KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
    assert.equal(tabs.getState().activeTabId, 'details');
    assert.equal(changes.length, 1);
    assert.ok(tabs.panelEl.querySelector('.aiw-comp-empty'));
    assert.ok(tabs.panelEl.textContent.includes('该分组没有数据'));

    // 传入空数组渲染整体空状态
    tabs.setTabs([]);
    assert.equal(tabs.getState().tabCount, 0);
    assert.equal(tabs.primaryListEl.hidden, true);
    assert.ok(tabs.panelEl.querySelector('.aiw-comp-empty'));

    tabs.destroy();
  } finally {
    rt.dispose();
  }
});

// =========================================================================
// 3. 通用动态层级标签页：支持主标签 + 可选二级子筛选（绝不写死分类名或数量）
// =========================================================================
await runTest('3. 通用层级标签页支持任意动态主标签与可选二级子筛选结构，零硬编码分类', async () => {
  const rt = createTestRuntime();
  try {
    const { win } = rt;
    const C = win.AiWorkspaceRegexComponents;
    const history = [];

    // 模拟 2 组结构：第一组带 7 个动态子筛选，第二组为 0 个子筛选的平铺区域
    const twoGroupConfig = [
      {
        id: 'section_alpha',
        label: '动态主区 Alpha',
        count: 14,
        defaultSubCategoryId: 'sub_1',
        subCategories: [
          { id: 'sub_1', label: '子项-一', count: 2 },
          { id: 'sub_2', label: '子项-二', count: 2 },
          { id: 'sub_3', label: '子项-三', count: 2 },
          { id: 'sub_4', label: '子项-四', count: 2 },
          { id: 'sub_5', label: '子项-五', count: 2 },
          { id: 'sub_6', label: '子项-六', count: 2 },
          { id: 'sub_7', label: '子项-七', count: 2 }
        ],
        renderPanel: ({ tabId, subCategoryId }) => `${tabId}/${subCategoryId}`
      },
      {
        id: 'section_beta',
        label: '动态主区 Beta',
        count: 5,
        subCategories: [],
        renderPanel: ({ tabId, subCategoryId }) => `${tabId}/${String(subCategoryId)}`
      }
    ];

    const tabs = C.createTabs({
      tabs: twoGroupConfig,
      onChange: (ev) => history.push({ tabId: ev.tabId, subId: ev.subCategoryId })
    });
    win.document.body.appendChild(tabs.el);

    // 主标签带二级筛选时展示二级筛选栏
    assert.equal(tabs.getState().activeTabId, 'section_alpha');
    assert.equal(tabs.getState().activeSubCategoryId, 'sub_1');
    assert.equal(tabs.subFilterEl.hidden, false);
    assert.equal(tabs.subFilterEl.querySelectorAll('[role="tab"]').length, 7);
    assert.equal(tabs.panelEl.textContent, 'section_alpha/sub_1');

    // 点击第 4 个二级筛选
    tabs.subFilterEl.querySelectorAll('[role="tab"]')[3].click();
    assert.equal(tabs.getState().activeSubCategoryId, 'sub_4');
    assert.equal(tabs.panelEl.textContent, 'section_alpha/sub_4');

    // 切换到无二级筛选的主区 Beta：二级筛选条自动隐藏
    tabs.primaryListEl.querySelectorAll('[role="tab"]')[1].click();
    assert.equal(tabs.getState().activeTabId, 'section_beta');
    assert.equal(tabs.getState().activeSubCategoryId, null);
    assert.equal(tabs.subFilterEl.hidden, true);
    assert.equal(tabs.panelEl.textContent, 'section_beta/null');

    // 切回主区 Alpha：记忆上次选中的二级筛选 sub_4
    tabs.primaryListEl.querySelectorAll('[role="tab"]')[0].click();
    assert.equal(tabs.getState().activeSubCategoryId, 'sub_4');

    // 动态替换为 4 组平铺标签结构，验证组件完全由传入配置驱动
    tabs.setTabs([
      { id: 'dyn_1', label: '动态一', count: 1 },
      { id: 'dyn_2', label: '动态二', count: 2 },
      { id: 'dyn_3', label: '动态三', count: 3 },
      { id: 'dyn_4', label: '动态四', count: 4 }
    ], { activeTabId: 'dyn_3' });

    assert.equal(tabs.getState().tabCount, 4);
    assert.equal(tabs.getState().activeTabId, 'dyn_3');
    assert.equal(tabs.subFilterEl.hidden, true);

    tabs.destroy();
  } finally {
    rt.dispose();
  }
});

// =========================================================================
// 4. 通用折叠展开面板与手风琴列表：展开收起、互斥、全展/全收与空状态
// =========================================================================
await runTest('4. 通用折叠展开面板支持懒加载、多开全部展开收起及手风琴单开互斥', async () => {
  const rt = createTestRuntime();
  try {
    const { win } = rt;
    const C = win.AiWorkspaceRegexComponents;
    let lazyRenderCount = 0;

    const single = C.createCollapsible({
      id: 'col_single',
      title: '单面板标题',
      summary: '摘要信息',
      badge: '3',
      lazy: true,
      renderBody: () => {
        lazyRenderCount += 1;
        return '懒加载正文';
      }
    });
    win.document.body.appendChild(single.el);

    assert.equal(single.isExpanded(), false);
    assert.equal(single.bodyEl.hidden, true);
    assert.equal(lazyRenderCount, 0);

    single.triggerEl.click();
    assert.equal(single.isExpanded(), true);
    assert.equal(single.bodyEl.hidden, false);
    assert.equal(single.triggerEl.getAttribute('aria-expanded'), 'true');
    assert.equal(lazyRenderCount, 1);
    assert.equal(single.bodyEl.textContent, '懒加载正文');

    // 多开列表模式（支持全部展开/全部收起）
    const multiList = C.createCollapsibleList({
      accordion: false,
      showToolbar: true,
      items: [
        { id: 'm1', title: '条目一', bodyText: '内容一' },
        { id: 'm2', title: '条目二', bodyText: '内容二' },
        { id: 'm3', title: '条目三', bodyText: '' }
      ]
    });
    win.document.body.appendChild(multiList.el);
    assert.deepEqual(Array.from(multiList.getExpandedIds()), []);
    multiList.expandAll();
    assert.deepEqual(Array.from(multiList.getExpandedIds()), ['m1', 'm2', 'm3']);
    multiList.collapseAll();
    assert.deepEqual(Array.from(multiList.getExpandedIds()), []);

    // 手风琴互斥模式
    const accordion = C.createCollapsibleList({
      accordion: true,
      defaultExpandedIds: ['a1', 'a2'],
      items: [
        { id: 'a1', title: '手风琴一', bodyText: 'A1' },
        { id: 'a2', title: '手风琴二', bodyText: 'A2' }
      ]
    });
    win.document.body.appendChild(accordion.el);
    assert.deepEqual(Array.from(accordion.getExpandedIds()), ['a1']);
    accordion.expandItem('a2');
    assert.deepEqual(Array.from(accordion.getExpandedIds()), ['a2']);

    // 空列表兜底
    accordion.setItems([]);
    assert.equal(accordion.getItemCount(), 0);
    assert.ok(accordion.el.querySelector('.aiw-comp-empty'));

    single.destroy();
    multiList.destroy();
    accordion.destroy();
  } finally {
    rt.dispose();
  }
});

// =========================================================================
// 5. 与 10.6.1 交互协议联动：select-tab (含 subTabId)、open/close、reset 与非法载荷拦截
// =========================================================================
await runTest('5. 通用组件绑定 AiWorkspaceRegexInteraction 协议：支持层级 subTabId、展开收起与重置同步', async () => {
  const rt = createTestRuntime();
  try {
    const { win } = rt;
    const I = win.AiWorkspaceRegexInteraction;
    const C = win.AiWorkspaceRegexComponents;

    const reg = I.registerComponentInstance({
      scope: 'zhiyu',
      contextId: 'ctx_1062_proto',
      conversationId: 'conv_1062',
      messageId: 'msg_1062',
      messageRevision: 'rev_1',
      html:
        '<div data-aiw-component-id="root">' +
          '<div data-aiw-action="select-tab" data-aiw-tab="tab_a">主标签A</div>' +
          '<div data-aiw-action="select-tab" data-aiw-tab="tab_b">主标签B</div>' +
          '<div data-aiw-component-id="panel_1">折叠体</div>' +
        '</div>',
      initialActiveTab: 'tab_a',
      initialActiveSubTab: 'sub_init'
    });
    assert.equal(reg.ok, true);
    assert.equal(reg.state.activeTab, 'tab_a');
    assert.equal(reg.state.activeSubTab, 'sub_init');

    const trustedCtx = Object.freeze({
      scope: 'zhiyu',
      contextId: reg.identity.contextId,
      contextToken: reg.identity.contextToken,
      conversationId: reg.identity.conversationId,
      messageId: reg.identity.messageId,
      messageRevision: reg.identity.messageRevision
    });

    const binding = {
      interactionModule: I,
      componentInstanceId: reg.instanceId,
      getComponentGeneration: () => I.getComponentInstance(reg.instanceId).identity.componentGeneration,
      trustedContext: trustedCtx
    };

    const tabs = C.createTabs({
      tabs: [
        {
          id: 'tab_a',
          label: '主标签A',
          subCategories: [
            { id: 'sub_init', label: '初始子项' },
            { id: 'sub_x', label: '子项X' }
          ]
        },
        { id: 'tab_b', label: '主标签B', subCategories: [] }
      ],
      activeTabId: 'tab_a',
      activeSubCategoryId: 'sub_init',
      interactionBinding: binding
    });
    win.document.body.appendChild(tabs.el);

    // 切换主标签 B -> 协议 state 同步清空 activeSubTab
    tabs.primaryListEl.querySelectorAll('[role="tab"]')[1].click();
    let st = I.getComponentInteractionState(reg.instanceId);
    assert.equal(st.activeTab, 'tab_b');
    assert.equal(st.activeSubTab, null);

    // 切回主标签 A 并切换二级 sub_x
    tabs.selectTab('tab_a', 'sub_x');
    st = I.getComponentInteractionState(reg.instanceId);
    assert.equal(st.activeTab, 'tab_a');
    assert.equal(st.activeSubTab, 'sub_x');

    // 折叠组件绑定协议 open / close
    const col = C.createCollapsible({
      id: 'col_p1',
      targetId: 'panel_1',
      title: '折叠面板',
      bodyText: '内容',
      interactionBinding: binding
    });
    win.document.body.appendChild(col.el);
    col.triggerEl.click();
    st = I.getComponentInteractionState(reg.instanceId);
    assert.equal(st.expandedTargets.includes('panel_1'), true);

    // 非法 subTabId 格式必须被协议拒绝
    const badSubRes = I.dispatchComponentAction({
      protocolVersion: 1,
      eventId: 'ev_bad_sub',
      componentInstanceId: reg.instanceId,
      componentGeneration: 1,
      action: 'select-tab',
      target: null,
      payload: { tabId: 'tab_a', subTabId: '../bad<script>' }
    }, trustedCtx);
    assert.equal(badSubRes.ok, false);
    assert.equal(badSubRes.errorCode, I.ERROR_CODES.INVALID_PAYLOAD);

    // reset 按钮恢复初始状态
    const resetBtn = C.createButton({
      label: '重置',
      action: 'reset',
      interactionBinding: binding
    });
    win.document.body.appendChild(resetBtn.el);
    resetBtn.el.click();
    st = I.getComponentInteractionState(reg.instanceId);
    assert.equal(st.expandedTargets.length, 0);
    assert.equal(st.activeTab, 'tab_a');
    assert.equal(st.activeSubTab, 'sub_init');

    tabs.destroy();
    col.destroy();
    resetBtn.destroy();
    I.disposeInteractionContext('ctx_1062_proto');
  } finally {
    rt.dispose();
  }
});

// =========================================================================
// 6. 与渲染器及隔离 iframe 联动：点击宿主控制条纯 CSS 更新 srcdoc，零松绑沙箱与 CSP
// =========================================================================
await runTest('6. 渲染器宿主控制条点击触发纯 CSS 状态投影至 iframe srcdoc，不重建 iframe 且保持 sandbox 与 CSP', async () => {
  const rt = createTestRuntime();
  try {
    const { win } = rt;
    const S = win.AiWorkspaceRegex;
    const P = win.AiWorkspaceRegexMessagePipeline;
    const R = win.AiWorkspaceRegexRenderer;
    const I = win.AiWorkspaceRegexInteraction;

    await S.createRegexRule('zhiyu', {
      name: '声明式折叠与标签卡',
      enabled: true,
      pattern: '\\[CARD\\]',
      replacement:
        '<div class="card" data-aiw-component-id="card-wrap">' +
          '<div data-aiw-action="select-tab" data-aiw-tab="t1">摘要</div>' +
          '<div data-aiw-action="select-tab" data-aiw-tab="t2">详情</div>' +
          '<div data-aiw-component-id="t1-box" data-aiw-tab="t1">Tab1正文</div>' +
          '<div data-aiw-component-id="t2-box" data-aiw-tab="t2">Tab2正文</div>' +
          '<div data-aiw-action="toggle" data-aiw-target="extra-note">展开附注</div>' +
          '<div data-aiw-component-id="extra-note">附注详细内容</div>' +
        '</div>'
    });
    R.setScopeRenderEnabled('zhiyu', true);

    const host = win.document.createElement('div');
    win.document.body.appendChild(host);
    const msg = { id: 'm1062_ui', role: 'assistant', content: '[CARD]', messageRevision: 'r1' };
    const pres = await P.prepareMessagePresentation({
      scope: 'zhiyu',
      contextId: 'ctx_1062_render',
      conversationId: 'c1062',
      messageId: 'm1062_ui',
      messageRevision: 'r1',
      message: msg
    });
    const ctrl = R.createMessageRenderController({
      scope: 'zhiyu',
      contextId: 'ctx_1062_render',
      conversationId: 'c1062',
      messageId: 'm1062_ui',
      messageRevision: 'r1',
      container: host
    });
    const renderRes = ctrl.renderMessagePresentation(pres);
    assert.equal(renderRes.mode, 'mixed');
    const instId = renderRes.interactionInstanceIds[0];
    assert.ok(instId);

    const iframeBefore = host.querySelector('iframe.aiw-regex-comp-iframe');
    assert.ok(iframeBefore);
    assert.equal(iframeBefore.getAttribute('sandbox'), '');
    assert.ok(iframeBefore.srcdoc.includes("script-src 'none'"));
    assert.equal(iframeBefore.srcdoc.includes('aiw-rt-collapsed'), true);
    assert.equal(iframeBefore.srcdoc.includes('data-aiw-interaction-css="true"'), true);

    // 宿主控制条应已挂载标签页、展开附注按钮与重置按钮
    const controlsWrap = host.querySelector('.aiw-regex-comp-controls');
    assert.ok(controlsWrap);
    const tabBtns = controlsWrap.querySelectorAll('.aiw-comp-tab-btn');
    assert.equal(tabBtns.length, 2);
    assert.equal(tabBtns[0].textContent, '摘要');
    assert.equal(tabBtns[1].textContent, '详情');

    // 点击第二个标签「详情」
    tabBtns[1].click();
    assert.equal(I.getComponentInteractionState(instId).activeTab, 't2');
    const iframeAfterTab = host.querySelector('iframe.aiw-regex-comp-iframe');
    assert.equal(iframeAfterTab, iframeBefore, '切换标签不得销毁重建 iframe');
    assert.equal(iframeAfterTab.getAttribute('sandbox'), '');
    assert.ok(iframeAfterTab.srcdoc.includes("script-src 'none'"));
    assert.ok(iframeAfterTab.srcdoc.includes('data-aiw-component-id="t2-box" data-aiw-tab="t2" class="aiw-rt-tab-active"'));

    // 点击宿主「展开附注」按钮
    const actionBtns = controlsWrap.querySelectorAll('.aiw-regex-comp-control-btns .aiw-comp-btn');
    assert.equal(actionBtns.length >= 2, true);
    const toggleActionBtn = actionBtns[0];
    assert.equal(toggleActionBtn.textContent, '展开附注');
    toggleActionBtn.click();
    assert.equal(I.getComponentInteractionState(instId).expandedTargets.includes('extra-note'), true);
    assert.equal(toggleActionBtn.getAttribute('aria-expanded'), 'true');
    assert.ok(iframeBefore.srcdoc.includes('data-aiw-component-id="extra-note" class="aiw-rt-open"'));

    // 更新全局 CSS（styleRevision 变更）：状态保留并重新同步新样式下 srcdoc 与宿主按钮
    await S.saveRegexGlobalCss('zhiyu', { enabled: true, css: '.card { border-radius: 12px; }' });
    const reRes = ctrl.renderMessagePresentation(pres);
    assert.equal(reRes.interactionInstanceIds[0], instId);
    const newIframe = host.querySelector('iframe.aiw-regex-comp-iframe');
    assert.ok(newIframe.srcdoc.includes('border-radius: 12px'));
    assert.ok(newIframe.srcdoc.includes('data-aiw-component-id="extra-note" class="aiw-rt-open"'));
    assert.equal(host.querySelector('.aiw-regex-comp-control-btns .aiw-comp-btn').getAttribute('aria-expanded'), 'true');

    // 点击宿主「重置」按钮恢复初始收起状态
    const resetActionBtn = host.querySelectorAll('.aiw-regex-comp-control-btns .aiw-comp-btn')[1];
    assert.equal(resetActionBtn.textContent, '重置');
    resetActionBtn.click();
    const afterReset = I.getComponentInteractionState(instId);
    assert.equal(afterReset.expandedTargets.length, 0);
    assert.equal(afterReset.activeTab, 't1');

    // 卸载控制器后清理全部宿主按钮事件与组件实例
    ctrl.disposeMessageRenderer();
    assert.equal(I.getComponentInstance(instId), null);
    assert.equal(host.querySelector('.aiw-regex-comp-controls'), null);
  } finally {
    rt.dispose();
  }
});

// =========================================================================
// 7. 主题切换兼容与缺失组件套件时的安全降级
// =========================================================================
await runTest('7. 主题/强调色属性适配以及缺失 AiWorkspaceRegexComponents 时的优雅降级', async () => {
  const rtTheme = createTestRuntime();
  try {
    const { win } = rtTheme;
    const C = win.AiWorkspaceRegexComponents;
    const b = C.createButton({ label: '主题按钮', theme: 'dark', accent: 'blue' });
    assert.equal(b.el.getAttribute('data-aiw-comp-theme'), 'dark');
    assert.equal(b.el.getAttribute('data-aiw-comp-accent'), 'blue');
    b.update({ theme: 'light', accent: 'green' });
    assert.equal(b.el.getAttribute('data-aiw-comp-theme'), 'light');
    assert.equal(b.el.getAttribute('data-aiw-comp-accent'), 'green');
    b.destroy();
  } finally {
    rtTheme.dispose();
  }

  // 缺失组件套件时渲染器必须无报错降级保留原隔离能力
  const rtNoComp = createTestRuntime({ skipComponentsModule: true });
  try {
    const { win } = rtNoComp;
    assert.equal(win.AiWorkspaceRegexComponents, undefined);
    await win.AiWorkspaceRegex.createRegexRule('dream', {
      name: '降级测试',
      enabled: true,
      pattern: '\\[X\\]',
      replacement: '<div data-aiw-component-id="p"><div data-aiw-action="toggle" data-aiw-target="p">开关</div></div>'
    });
    win.AiWorkspaceRegexRenderer.setScopeRenderEnabled('dream', true);
    const host = win.document.createElement('div');
    win.document.body.appendChild(host);
    const pres = await win.AiWorkspaceRegexMessagePipeline.prepareMessagePresentation({
      scope: 'dream',
      contextId: 'ctx_nocomp',
      conversationId: 'c_nc',
      messageId: 'm_nc',
      message: { id: 'm_nc', role: 'assistant', content: '[X]' }
    });
    const ctrl = win.AiWorkspaceRegexRenderer.createMessageRenderController({
      scope: 'dream',
      contextId: 'ctx_nocomp',
      conversationId: 'c_nc',
      messageId: 'm_nc',
      container: host
    });
    const r = ctrl.renderMessagePresentation(pres);
    assert.equal(r.rendered, true);
    assert.equal(host.querySelectorAll('iframe').length, 1);
    assert.equal(host.querySelector('.aiw-regex-comp-controls'), null);
    ctrl.disposeMessageRenderer();
  } finally {
    rtNoComp.dispose();
  }
});

// =========================================================================
// 8. 严格阶段边界守卫：默认关闭聊天测试开关、不读写真实记忆、无悬浮球与硬编码分类
// =========================================================================
await runTest('8. 严格遵守 10.6.2 阶段边界：测试开关默认关闭、零记忆读写、零悬浮球及零硬编码分类', async () => {
  const rt = createTestRuntime();
  try {
    const { win } = rt;
    const R = win.AiWorkspaceRegexRenderer;
    const flags = R.getTestFlags();
    assert.deepEqual({ zhiyu: flags.zhiyu, dream: flags.dream }, { zhiyu: false, dream: false });
    assert.equal(rt.getMemoryTouchCount(), 0);

    // 静态检查组件源码禁止硬编码记忆分类名、禁止悬浮球或记忆面板、禁止开放 postMessage
    const compSrc = readRepoFile('js/ai-workspace-regex-components.js');
    const forbiddenLiterals = [
      '永久记忆',
      '长期记忆',
      '短期记忆',
      '短期摘要',
      '长期计划',
      '身份信息',
      'postMessage',
      'ai-workspace-memory',
      'floating-ball',
      'floatingBall'
    ];
    for (const token of forbiddenLiterals) {
      assert.equal(compSrc.includes(token), false, `组件源码不应包含跨阶段字面量: ${token}`);
    }

    // 检查 CSS 包含 10.6.2 通用组件核心样式定义
    const cssSrc = readRepoFile('css/ai-workspace.css');
    for (const cls of ['.aiw-comp-btn', '.aiw-comp-tabs', '.aiw-comp-subtablist', '.aiw-comp-collapsible', '.aiw-comp-empty', '.aiw-regex-comp-controls']) {
      assert.equal(cssSrc.includes(cls), true, `CSS 缺少通用组件样式: ${cls}`);
    }
  } finally {
    rt.dispose();
  }
});

console.log(`\nALL ${passedCount} PHASE 10.6.2 COMPONENT TESTS PASSED`);
