// tests/ai-workspace-regex-interaction.test.mjs
// 知屿 / 织梦正则系统 第十阶段（10.6.1）公共组件交互协议与安全事件机制完整自动化测试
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

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function waitUntil(predicate, timeoutMs = 2500, stepMs = 15) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    if (predicate()) return true;
    await sleep(stepMs);
  }
  return !!predicate();
}

function createTestRuntime(options = {}) {
  const dom = new JSDOM('<!DOCTYPE html><html><head></head><body><div id="app"></div></body></html>', {
    url: 'http://localhost/',
    runScripts: 'outside-only'
  });

  const configStore = new Map();
  const chatStore = new Map();
  const dreamStore = new Map();
  let memoryWriteCount = 0;
  let dbChatPutCount = 0;
  let dbConfigPutCount = 0;

  const dbMock = {
    config: {
      async get(key) { return configStore.get(key); },
      async put(record) {
        dbConfigPutCount += 1;
        configStore.set(record.key, structuredClone(record));
        return record.key;
      },
      async delete(key) { configStore.delete(key); }
    },
    chats: {
      async get(id) { return chatStore.get(id) || null; },
      async put(rec) {
        dbChatPutCount += 1;
        chatStore.set(rec.id, structuredClone(rec));
        return rec.id;
      },
      async delete(id) { chatStore.delete(id); },
      toCollection() { return { toArray: async () => Array.from(chatStore.values()).map((x) => structuredClone(x)) }; }
    },
    characters: {
      toCollection() { return { toArray: async () => [] }; }
    },
    memories: {
      where() { return { toArray: async () => [] }; },
      async put() { memoryWriteCount += 1; },
      async add() { memoryWriteCount += 1; }
    },
    messages: {
      where() { return { toArray: async () => [] }; }
    },
    dreamStories: {
      async get(id) { return dreamStore.get(id) || null; },
      async put(rec) { dreamStore.set(rec.id, structuredClone(rec)); return rec.id; },
      async delete(id) { dreamStore.delete(id); },
      toCollection() { return { toArray: async () => Array.from(dreamStore.values()).map((x) => structuredClone(x)) }; }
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
    configStore,
    chatStore,
    dreamStore,
    getMutationCounts() {
      return { memoryWriteCount, dbChatPutCount, dbConfigPutCount };
    },
    resetMutationCounts() {
      memoryWriteCount = 0;
      dbChatPutCount = 0;
      dbConfigPutCount = 0;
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
// 1. 默认测试开关为 false，且知屿与织梦初始不启用未授权交互
// =========================================================================
await runTest('1. 默认测试开关保持关闭且主界面无悬浮球或未授权交互UI', async () => {
  const rt = createTestRuntime();
  try {
    const { win } = rt;
    const renderer = win.AiWorkspaceRegexRenderer;
    const interaction = win.AiWorkspaceRegexInteraction;
    assert.ok(renderer, 'Renderer loaded');
    assert.ok(interaction, 'Interaction loaded');

    const flags = renderer.getTestFlags();
    assert.equal(flags.zhiyu, false);
    assert.equal(flags.dream, false);
    assert.equal(renderer.isScopeRenderEnabled('zhiyu'), false);
    assert.equal(renderer.isScopeRenderEnabled('dream'), false);

    const htmlSrc = readRepoFile('index.html');
    assert.ok(htmlSrc.includes('js/ai-workspace-regex-interaction.js'), 'index.html should load interaction module');
    assert.equal(win.document.querySelector('.aiw-floating-ball'), null);
    assert.equal(win.document.querySelector('[data-aiw-action]'), null);
  } finally {
    rt.dispose();
  }
});

// =========================================================================
// 2. 声明式交互协议正常解析有限白名单属性
// =========================================================================
await runTest('2. 声明式交互协议正常解析有限白名单 data-aiw-* 属性', async () => {
  const rt = createTestRuntime();
  try {
    const { interaction } = { interaction: rt.win.AiWorkspaceRegexInteraction };
    const html = `
      <div class="status-card" data-aiw-component-id="root-card">
        <div data-aiw-action="toggle" data-aiw-target="detail-box">展开详情</div>
        <div data-aiw-component-id="detail-box">详情内容</div>
        <div data-aiw-action="select-tab" data-aiw-tab="tab-stats">属性</div>
      </div>
    `;
    const desc = interaction.parseDeclarativeDescriptor(html);
    assert.equal(desc.ok, true);
    assert.equal(desc.protocolVersion, 1);
    assert.equal(desc.targets.includes('root-card'), true);
    assert.equal(desc.targets.includes('detail-box'), true);
    assert.equal(desc.tabs.includes('tab-stats'), true);
    assert.equal(desc.triggers.length, 2);
    assert.equal(desc.triggers[0].action, 'toggle');
    assert.equal(desc.triggers[0].target, 'detail-box');
    assert.equal(desc.triggers[1].action, 'select-tab');
    assert.equal(desc.triggers[1].tab, 'tab-stats');
  } finally {
    rt.dispose();
  }
});

// =========================================================================
// 3. DOMPurify 窄白名单仅放行 data-aiw-* 且剥离危险标签/事件/未知 data-*
// =========================================================================
await runTest('3. DOMPurify 与声明解析剥离脚本、onclick、button、未知 data-* 且保留合法声明式属性', async () => {
  const rt = createTestRuntime();
  try {
    const { win } = rt;
    const preview = win.AiWorkspaceRegexPreview;
    const interaction = win.AiWorkspaceRegexInteraction;

    const dirtyHtml = `
      <div class="card"
           data-aiw-component-id="panel-1"
           data-aiw-unknown="hack"
           data-arbitrary="strip-me"
           onclick="alert(1)">
        <span data-aiw-action="toggle" data-aiw-target="panel-1" data-aiw-tab="tab-a" onclick="evil()">点我</span>
        <span data-aiw-action="javascript:alert(1)" data-aiw-target="bad<script>">坏声明</span>
        <button type="button" data-aiw-action="open" data-aiw-target="panel-1">按钮应被剥离</button>
        <a href="javascript:alert(2)" data-aiw-action="close" data-aiw-target="panel-1">链接</a>
        <script>window.__hacked = true;</script>
      </div>
    `;

    const clean = preview.sanitizeHtmlFragment(dirtyHtml);
    assert.equal(clean.ok, true);
    assert.equal(win.__hacked, undefined);

    const holder = win.document.createElement('div');
    holder.innerHTML = clean.sanitizedBodyHtml;
    const rootDiv = holder.querySelector('.card');
    assert.ok(rootDiv);
    assert.equal(rootDiv.getAttribute('data-aiw-component-id'), 'panel-1');
    assert.equal(rootDiv.getAttribute('data-aiw-unknown'), null);
    assert.equal(rootDiv.getAttribute('data-arbitrary'), null);
    assert.equal(rootDiv.getAttribute('onclick'), null);
    assert.equal(holder.querySelector('script'), null);
    assert.equal(holder.querySelector('button'), null);

    const spans = holder.querySelectorAll('span');
    assert.equal(spans[0].getAttribute('data-aiw-action'), 'toggle');
    assert.equal(spans[0].getAttribute('data-aiw-target'), 'panel-1');
    assert.equal(spans[0].getAttribute('onclick'), null);
    assert.equal(spans[1].getAttribute('data-aiw-action'), null);
    assert.equal(spans[1].getAttribute('data-aiw-target'), null);

    const desc = interaction.parseDeclarativeDescriptor(clean.sanitizedBodyHtml);
    assert.equal(desc.ok, true);
    assert.equal(desc.targets.includes('panel-1'), true);
    assert.equal(desc.triggers.some((t) => t.action === 'toggle' && t.target === 'panel-1'), true);
    assert.equal(desc.triggers.some((t) => t.action === 'javascript:alert(1)'), false);
  } finally {
    rt.dispose();
  }
});

// =========================================================================
// 4. 合法动作切换临时展示状态，预留动作明确返回 ACTION_NOT_IMPLEMENTED
// =========================================================================
await runTest('4. 合法动作 toggle/open/close/select-tab/reset 更新临时状态，预留动作返回 ACTION_NOT_IMPLEMENTED', async () => {
  const rt = createTestRuntime();
  try {
    const I = rt.win.AiWorkspaceRegexInteraction;
    const reg = I.registerComponentInstance({
      scope: 'zhiyu',
      contextId: 'ctx_t4',
      conversationId: 'chat_t4',
      messageId: 'msg_t4',
      messageRevision: 'rev_1',
      html: `
        <div data-aiw-component-id="card-1">
          <div data-aiw-component-id="sec-a"></div>
          <div data-aiw-action="select-tab" data-aiw-tab="tab-bio"></div>
          <div data-aiw-action="select-tab" data-aiw-tab="tab-rel"></div>
        </div>
      `
    });
    assert.equal(reg.ok, true);
    const trusted = {
      scope: 'zhiyu',
      contextId: 'ctx_t4',
      contextToken: reg.identity.contextToken,
      conversationId: 'chat_t4',
      messageId: 'msg_t4',
      messageRevision: 'rev_1'
    };

    const r1 = I.dispatchComponentAction({
      protocolVersion: 1,
      eventId: 'e1',
      componentInstanceId: reg.instanceId,
      componentGeneration: 1,
      action: 'open',
      target: 'sec-a',
      payload: null
    }, trusted);
    assert.equal(r1.ok, true);
    assert.equal(r1.state.expandedTargets.includes('sec-a'), true);

    const r2 = I.dispatchComponentAction({
      protocolVersion: 1,
      eventId: 'e2',
      componentInstanceId: reg.instanceId,
      componentGeneration: 1,
      action: 'toggle',
      target: 'sec-a',
      payload: null
    }, trusted);
    assert.equal(r2.ok, true);
    assert.equal(r2.state.expandedTargets.includes('sec-a'), false);

    const r3 = I.dispatchComponentAction({
      protocolVersion: 1,
      eventId: 'e3',
      componentInstanceId: reg.instanceId,
      componentGeneration: 1,
      action: 'toggle',
      target: 'sec-a',
      payload: { expanded: true }
    }, trusted);
    assert.equal(r3.ok, true);
    assert.equal(r3.state.expandedTargets.includes('sec-a'), true);

    const r4 = I.dispatchComponentAction({
      protocolVersion: 1,
      eventId: 'e4',
      componentInstanceId: reg.instanceId,
      componentGeneration: 1,
      action: 'close',
      target: 'sec-a',
      payload: null
    }, trusted);
    assert.equal(r4.ok, true);
    assert.equal(r4.state.expandedTargets.includes('sec-a'), false);

    const r5 = I.dispatchComponentAction({
      protocolVersion: 1,
      eventId: 'e5',
      componentInstanceId: reg.instanceId,
      componentGeneration: 1,
      action: 'select-tab',
      target: null,
      payload: { tabId: 'tab-rel' }
    }, trusted);
    assert.equal(r5.ok, true);
    assert.equal(r5.state.activeTab, 'tab-rel');

    const rOpenAgain = I.dispatchComponentAction({
      protocolVersion: 1,
      eventId: 'e5b',
      componentInstanceId: reg.instanceId,
      componentGeneration: 1,
      action: 'open',
      target: 'card-1',
      payload: null
    }, trusted);
    assert.equal(rOpenAgain.ok, true);

    const rReset = I.dispatchComponentAction({
      protocolVersion: 1,
      eventId: 'e6',
      componentInstanceId: reg.instanceId,
      componentGeneration: 1,
      action: 'reset',
      target: null,
      payload: null
    }, trusted);
    assert.equal(rReset.ok, true);
    assert.equal(rReset.state.expandedTargets.length, 0);
    assert.equal(rReset.state.activeTab, null);

    for (const reserved of ['expand-all', 'collapse-all', 'set-visible']) {
      const rResv = I.dispatchComponentAction({
        protocolVersion: 1,
        eventId: 'resv_' + reserved,
        componentInstanceId: reg.instanceId,
        componentGeneration: 1,
        action: reserved,
        target: null,
        payload: null
      }, trusted);
      assert.equal(rResv.ok, false);
      assert.equal(rResv.errorCode, I.ERROR_CODES.ACTION_NOT_IMPLEMENTED);
    }
  } finally {
    rt.dispose();
  }
});

// =========================================================================
// 5. 未知/高危动作拒绝且动作注册表不可篡改
// =========================================================================
await runTest('5. 未知及高危动作返回 ACTION_NOT_ALLOWED 且注册表不可注入篡改', async () => {
  const rt = createTestRuntime();
  try {
    const I = rt.win.AiWorkspaceRegexInteraction;
    const reg = I.registerComponentInstance({
      scope: 'dream',
      contextId: 'ctx_t5',
      conversationId: 'story_t5',
      messageId: 'msg_t5',
      html: '<div data-aiw-component-id="c1"></div>'
    });
    const trusted = {
      scope: 'dream',
      contextId: 'ctx_t5',
      contextToken: reg.identity.contextToken,
      conversationId: 'story_t5',
      messageId: 'msg_t5'
    };

    try { I.SUPPORTED_ACTIONS['execute-js'] = { name: 'execute-js' }; } catch (_) {}
    assert.equal(I.SUPPORTED_ACTIONS['execute-js'], undefined);

    for (const badAct of ['execute-js', 'delete-chat', 'save-memory', 'update-preset', 'eval']) {
      const res = I.dispatchComponentAction({
        protocolVersion: 1,
        eventId: 'bad_' + badAct,
        componentInstanceId: reg.instanceId,
        componentGeneration: 1,
        action: badAct,
        target: 'c1',
        payload: null
      }, trusted);
      assert.equal(res.ok, false);
      assert.equal(res.errorCode, I.ERROR_CODES.ACTION_NOT_ALLOWED);
    }
  } finally {
    rt.dispose();
  }
});

// =========================================================================
// 6. 仅由宿主生成可信实例 ID，HTML 内伪造无法冒用身份
// =========================================================================
await runTest('6. 宿主独立生成 componentInstanceId 与 componentGeneration，拒绝 HTML 冒用身份', async () => {
  const rt = createTestRuntime();
  try {
    const I = rt.win.AiWorkspaceRegexInteraction;
    const reg = I.registerComponentInstance({
      scope: 'zhiyu',
      contextId: 'ctx_t6',
      conversationId: 'chat_t6',
      messageId: 'msg_t6',
      html: '<div id="forged_inst_1" data-aiw-component-id="forged_inst_1"></div>'
    });
    assert.equal(reg.ok, true);
    assert.notEqual(reg.instanceId, 'forged_inst_1');
    assert.equal(reg.identity.componentGeneration, 1);

    const forgedRes = I.dispatchComponentAction({
      protocolVersion: 1,
      eventId: 'ev_forged',
      componentInstanceId: 'forged_inst_1',
      componentGeneration: 1,
      action: 'open',
      target: 'forged_inst_1',
      payload: null
    }, {
      scope: 'zhiyu',
      contextId: 'ctx_t6',
      contextToken: reg.identity.contextToken,
      conversationId: 'chat_t6',
      messageId: 'msg_t6'
    });
    assert.equal(forgedRes.ok, false);
    assert.equal(forgedRes.errorCode, I.ERROR_CODES.INSTANCE_NOT_FOUND);
  } finally {
    rt.dispose();
  }
});

// =========================================================================
// 7. 错误 protocolVersion 或缺少必需字段的事件一律拒绝
// =========================================================================
await runTest('7. 错误 protocolVersion 或缺少必需字段一律拒绝', async () => {
  const rt = createTestRuntime();
  try {
    const I = rt.win.AiWorkspaceRegexInteraction;
    const reg = I.registerComponentInstance({
      scope: 'zhiyu',
      contextId: 'ctx_t7',
      conversationId: 'c7',
      messageId: 'm7',
      html: '<div data-aiw-component-id="t1"></div>'
    });
    const trusted = { scope: 'zhiyu', contextId: 'ctx_t7', contextToken: reg.identity.contextToken, conversationId: 'c7', messageId: 'm7' };

    for (const badVer of [2, '1', null, undefined]) {
      const r = I.dispatchComponentAction({
        protocolVersion: badVer,
        eventId: 'ev_ver',
        componentInstanceId: reg.instanceId,
        componentGeneration: 1,
        action: 'open',
        target: 't1',
        payload: null
      }, trusted);
      assert.equal(r.ok, false);
      assert.equal(r.errorCode, I.ERROR_CODES.INVALID_PROTOCOL);
    }

    const rNoEventId = I.dispatchComponentAction({
      protocolVersion: 1,
      componentInstanceId: reg.instanceId,
      componentGeneration: 1,
      action: 'open',
      target: 't1',
      payload: null
    }, trusted);
    assert.equal(rNoEventId.ok, false);
    assert.equal(rNoEventId.errorCode, I.ERROR_CODES.INVALID_EVENT);

    const rBadGen = I.dispatchComponentAction({
      protocolVersion: 1,
      eventId: 'ev_g',
      componentInstanceId: reg.instanceId,
      componentGeneration: 0,
      action: 'open',
      target: 't1',
      payload: null
    }, trusted);
    assert.equal(rBadGen.ok, false);
    assert.equal(rBadGen.errorCode, I.ERROR_CODES.INVALID_EVENT);
  } finally {
    rt.dispose();
  }
});

// =========================================================================
// 8. 未声明字段及原型污染属性（__proto__/constructor/prototype）被拒绝
// =========================================================================
await runTest('8. 未声明字段（handler/callback/scope）及原型污染属性被拒绝', async () => {
  const rt = createTestRuntime();
  try {
    const I = rt.win.AiWorkspaceRegexInteraction;
    const reg = I.registerComponentInstance({
      scope: 'zhiyu',
      contextId: 'ctx_t8',
      conversationId: 'c8',
      messageId: 'm8',
      html: '<div data-aiw-component-id="t1"></div>'
    });
    const trusted = { scope: 'zhiyu', contextId: 'ctx_t8', contextToken: reg.identity.contextToken, conversationId: 'c8', messageId: 'm8' };

    const rExtra = I.dispatchComponentAction({
      protocolVersion: 1,
      eventId: 'ev_ext',
      componentInstanceId: reg.instanceId,
      componentGeneration: 1,
      action: 'open',
      target: 't1',
      payload: null,
      handler: () => {},
      scope: 'dream'
    }, trusted);
    assert.equal(rExtra.ok, false);
    assert.equal(rExtra.errorCode, I.ERROR_CODES.INVALID_EVENT);

    const pollutedEvent = JSON.parse(JSON.stringify({
      protocolVersion: 1,
      eventId: 'ev_proto',
      componentInstanceId: reg.instanceId,
      componentGeneration: 1,
      action: 'open',
      target: 't1',
      payload: null
    }));
    Object.defineProperty(pollutedEvent, '__proto__', { value: { polluted: true }, enumerable: true });
    const rProto = I.dispatchComponentAction(pollutedEvent, trusted);
    assert.equal(rProto.ok, false);
    assert.equal(rProto.errorCode, I.ERROR_CODES.INVALID_EVENT);
  } finally {
    rt.dispose();
  }
});

// =========================================================================
// 9. payload 嵌套对象、函数、超大字符串或非法字段拒绝
// =========================================================================
await runTest('9. 非法 payload（嵌套/函数/超大/未允许字段/原型污染）被拒绝', async () => {
  const rt = createTestRuntime();
  try {
    const I = rt.win.AiWorkspaceRegexInteraction;
    const reg = I.registerComponentInstance({
      scope: 'zhiyu',
      contextId: 'ctx_t9',
      conversationId: 'c9',
      messageId: 'm9',
      html: '<div data-aiw-component-id="t1"></div>'
    });
    const trusted = { scope: 'zhiyu', contextId: 'ctx_t9', contextToken: reg.identity.contextToken, conversationId: 'c9', messageId: 'm9' };

    const badPayloads = [
      { expanded: true, nested: { a: 1 } },
      { fn: () => 'x' },
      { source: 'a'.repeat(300) },
      { expanded: 'yes' },
      { arbitraryField: true },
      Object.defineProperty({ expanded: true }, 'constructor', { value: 'bad', enumerable: true })
    ];

    for (let i = 0; i < badPayloads.length; i++) {
      const r = I.dispatchComponentAction({
        protocolVersion: 1,
        eventId: 'p_bad_' + i,
        componentInstanceId: reg.instanceId,
        componentGeneration: 1,
        action: 'toggle',
        target: 't1',
        payload: badPayloads[i]
      }, trusted);
      assert.equal(r.ok, false);
      assert.equal(r.errorCode, I.ERROR_CODES.INVALID_PAYLOAD);
    }
  } finally {
    rt.dispose();
  }
});

// =========================================================================
// 10. 缺少 trustedContext 或跨作用域/跨会话伪造事件拒绝
// =========================================================================
await runTest('10. 缺少可信宿主上下文、跨 zhiyu/dream 作用域或跨会话事件均被拒绝', async () => {
  const rt = createTestRuntime();
  try {
    const I = rt.win.AiWorkspaceRegexInteraction;
    const reg = I.registerComponentInstance({
      scope: 'zhiyu',
      contextId: 'ctx_zhiyu_10',
      conversationId: 'chat_10',
      messageId: 'msg_10',
      html: '<div data-aiw-component-id="t10"></div>'
    });

    const baseEv = {
      protocolVersion: 1,
      eventId: 'ev_10',
      componentInstanceId: reg.instanceId,
      componentGeneration: 1,
      action: 'open',
      target: 't10',
      payload: null
    };

    const rNoCtx = I.dispatchComponentAction(baseEv, null);
    assert.equal(rNoCtx.ok, false);
    assert.equal(rNoCtx.errorCode, I.ERROR_CODES.INVALID_EVENT);

    const rCrossScope = I.dispatchComponentAction(baseEv, {
      scope: 'dream',
      contextId: 'ctx_zhiyu_10',
      contextToken: reg.identity.contextToken,
      conversationId: 'chat_10',
      messageId: 'msg_10'
    });
    assert.equal(rCrossScope.ok, false);
    assert.equal(rCrossScope.errorCode, I.ERROR_CODES.STALE_INSTANCE);

    const rCrossConv = I.dispatchComponentAction(baseEv, {
      scope: 'zhiyu',
      contextId: 'ctx_zhiyu_10',
      contextToken: reg.identity.contextToken,
      conversationId: 'chat_other',
      messageId: 'msg_10'
    });
    assert.equal(rCrossConv.ok, false);
    assert.equal(rCrossConv.errorCode, I.ERROR_CODES.STALE_INSTANCE);
  } finally {
    rt.dispose();
  }
});

// =========================================================================
// 11. target 范围校验：自身目标通过、其他组件目标 TARGET_OUT_OF_SCOPE、不存在 TARGET_NOT_FOUND
// =========================================================================
await runTest('11. target 受控范围校验精确区分自身目标、跨组件目标与不存在目标', async () => {
  const rt = createTestRuntime();
  try {
    const I = rt.win.AiWorkspaceRegexInteraction;
    const regA = I.registerComponentInstance({
      scope: 'zhiyu',
      contextId: 'ctx_t11',
      conversationId: 'c11',
      messageId: 'm11',
      html: '<div data-aiw-component-id="panel-a"></div>'
    });
    const regB = I.registerComponentInstance({
      scope: 'zhiyu',
      contextId: 'ctx_t11',
      conversationId: 'c11',
      messageId: 'm11',
      html: '<div data-aiw-component-id="panel-b"></div>'
    });
    const trustedA = { scope: 'zhiyu', contextId: 'ctx_t11', contextToken: regA.identity.contextToken, conversationId: 'c11', messageId: 'm11' };

    const rSelf = I.dispatchComponentAction({
      protocolVersion: 1, eventId: 'e11_1', componentInstanceId: regA.instanceId, componentGeneration: 1, action: 'open', target: 'panel-a', payload: null
    }, trustedA);
    assert.equal(rSelf.ok, true);

    const rOther = I.dispatchComponentAction({
      protocolVersion: 1, eventId: 'e11_2', componentInstanceId: regA.instanceId, componentGeneration: 1, action: 'open', target: 'panel-b', payload: null
    }, trustedA);
    assert.equal(rOther.ok, false);
    assert.equal(rOther.errorCode, I.ERROR_CODES.TARGET_OUT_OF_SCOPE);

    const rMissing = I.dispatchComponentAction({
      protocolVersion: 1, eventId: 'e11_3', componentInstanceId: regA.instanceId, componentGeneration: 1, action: 'open', target: 'ghost-target', payload: null
    }, trustedA);
    assert.equal(rMissing.ok, false);
    assert.equal(rMissing.errorCode, I.ERROR_CODES.TARGET_NOT_FOUND);

    assert.ok(regB.instanceId);
  } finally {
    rt.dispose();
  }
});

// =========================================================================
// 12. 重复 eventId / 重放攻击防护拦截
// =========================================================================
await runTest('12. 重复 eventId 重放事件拦截', async () => {
  const rt = createTestRuntime();
  try {
    const I = rt.win.AiWorkspaceRegexInteraction;
    const reg = I.registerComponentInstance({
      scope: 'zhiyu', contextId: 'ctx_12', conversationId: 'c12', messageId: 'm12', html: '<div data-aiw-component-id="box"></div>'
    });
    const trusted = { scope: 'zhiyu', contextId: 'ctx_12', contextToken: reg.identity.contextToken, conversationId: 'c12', messageId: 'm12' };

    const first = I.dispatchComponentAction({
      protocolVersion: 1, eventId: 'dup_id', componentInstanceId: reg.instanceId, componentGeneration: 1, action: 'toggle', target: 'box', payload: null
    }, trusted);
    assert.equal(first.ok, true);
    assert.equal(first.state.expandedTargets.includes('box'), true);

    const replay = I.dispatchComponentAction({
      protocolVersion: 1, eventId: 'dup_id', componentInstanceId: reg.instanceId, componentGeneration: 1, action: 'toggle', target: 'box', payload: null
    }, trusted);
    assert.equal(replay.ok, false);
    assert.equal(replay.errorCode, I.ERROR_CODES.INVALID_EVENT);
    assert.equal(I.getComponentInteractionState(reg.instanceId).expandedTargets.includes('box'), true);
  } finally {
    rt.dispose();
  }
});

// =========================================================================
// 13. 外部 window.postMessage / MessageEvent（含 origin: 'null'）硬拒绝
// =========================================================================
await runTest('13. 外部 postMessage / MessageEvent 含 origin:"null" 一律硬拒绝', async () => {
  const rt = createTestRuntime();
  try {
    const I = rt.win.AiWorkspaceRegexInteraction;
    const reg = I.registerComponentInstance({
      scope: 'zhiyu', contextId: 'ctx_13', conversationId: 'c13', messageId: 'm13', html: '<div data-aiw-component-id="box"></div>'
    });
    const trusted = { scope: 'zhiyu', contextId: 'ctx_13', contextToken: reg.identity.contextToken, conversationId: 'c13', messageId: 'm13' };

    const fakePostMsg = {
      origin: 'null',
      source: rt.win,
      data: { protocolVersion: 1, eventId: 'pm1', componentInstanceId: reg.instanceId, componentGeneration: 1, action: 'open', target: 'box' }
    };
    const rDirect = I.verifyExternalMessageEnvelope(fakePostMsg);
    assert.equal(rDirect.ok, false);
    assert.equal(rDirect.errorCode, I.ERROR_CODES.ACTION_NOT_ALLOWED);

    const rDispatch = I.dispatchComponentAction(fakePostMsg, trusted);
    assert.equal(rDispatch.ok, false);
    assert.equal(rDispatch.errorCode, I.ERROR_CODES.ACTION_NOT_ALLOWED);
  } finally {
    rt.dispose();
  }
});

// =========================================================================
// 14. 事件体积超限 & 组件目标数量超限返回 RESOURCE_LIMIT_EXCEEDED
// =========================================================================
await runTest('14. 单事件序列化超限与单组件交互目标数超限返回 RESOURCE_LIMIT_EXCEEDED', async () => {
  const rt = createTestRuntime();
  try {
    const I = rt.win.AiWorkspaceRegexInteraction;
    let tooManyHtml = '<div>';
    for (let i = 0; i < 66; i++) {
      tooManyHtml += `<div data-aiw-component-id="tgt_${i}"></div>`;
    }
    tooManyHtml += '</div>';
    const descOver = I.parseDeclarativeDescriptor(tooManyHtml);
    assert.equal(descOver.ok, false);
    assert.equal(descOver.errorCode, I.ERROR_CODES.RESOURCE_LIMIT_EXCEEDED);

    const reg = I.registerComponentInstance({
      scope: 'zhiyu', contextId: 'ctx_14', conversationId: 'c14', messageId: 'm14', html: '<div data-aiw-component-id="t0"></div>'
    });
    const trusted = { scope: 'zhiyu', contextId: 'ctx_14', contextToken: reg.identity.contextToken, conversationId: 'c14', messageId: 'm14' };
    const oversizedEv = {
      protocolVersion: 1,
      eventId: 'ev_14',
      componentInstanceId: reg.instanceId,
      componentGeneration: 1,
      action: 'open',
      target: 't0',
      payload: { source: 'x'.repeat(4200) }
    };
    const rOver = I.dispatchComponentAction(oversizedEv, trusted);
    assert.equal(rOver.ok, false);
    assert.equal(rOver.errorCode, I.ERROR_CODES.RESOURCE_LIMIT_EXCEEDED);
  } finally {
    rt.dispose();
  }
});

// =========================================================================
// 15. 高频连续触发速率限制返回 RATE_LIMITED
// =========================================================================
await runTest('15. 单组件高频连续触发受速率限制控制并返回 RATE_LIMITED', async () => {
  const rt = createTestRuntime();
  try {
    const I = rt.win.AiWorkspaceRegexInteraction;
    const reg = I.registerComponentInstance({
      scope: 'zhiyu', contextId: 'ctx_15', conversationId: 'c15', messageId: 'm15', html: '<div data-aiw-component-id="t15"></div>'
    });
    const trusted = { scope: 'zhiyu', contextId: 'ctx_15', contextToken: reg.identity.contextToken, conversationId: 'c15', messageId: 'm15' };

    const maxPerSec = I.INTERACTION_LIMITS.MAX_ACTIONS_PER_SECOND;
    for (let i = 0; i < maxPerSec; i++) {
      const okRes = I.dispatchComponentAction({
        protocolVersion: 1, eventId: 'rate_' + i, componentInstanceId: reg.instanceId, componentGeneration: 1, action: 'toggle', target: 't15', payload: null
      }, trusted);
      assert.equal(okRes.ok, true);
    }

    const limitedRes = I.dispatchComponentAction({
      protocolVersion: 1, eventId: 'rate_over', componentInstanceId: reg.instanceId, componentGeneration: 1, action: 'toggle', target: 't15', payload: null
    }, trusted);
    assert.equal(limitedRes.ok, false);
    assert.equal(limitedRes.errorCode, I.ERROR_CODES.RATE_LIMITED);
  } finally {
    rt.dispose();
  }
});

// =========================================================================
// 16. 仅变更临时内存展示状态，绝不触及原文、存储、DB、记忆或 AI 配置
// =========================================================================
await runTest('16. 交互状态变更仅保存在内存且不修改原始消息/DB/记忆/AI 配置', async () => {
  const rt = createTestRuntime();
  try {
    const { win } = rt;
    const I = win.AiWorkspaceRegexInteraction;
    const P = win.AiWorkspaceRegexMessagePipeline;
    const R = win.AiWorkspaceRegexRenderer;
    const S = win.AiWorkspaceRegex;

    await S.createRegexRule('zhiyu', {
      name: '记忆面板',
      enabled: true,
      pattern: '\\[PANEL\\]',
      replacement: '<div data-aiw-component-id="mem-p"><div data-aiw-action="toggle" data-aiw-target="mem-p">切换</div></div>'
    });
    R.setScopeRenderEnabled('zhiyu', true);

    const rawMsg = { id: 'msg_16', role: 'assistant', content: '正文 [PANEL]', createdAt: Date.now() };
    const pres = await P.prepareMessagePresentation({
      scope: 'zhiyu', contextId: 'ctx_16', conversationId: 'chat_16', messageId: 'msg_16', message: rawMsg
    });
    const host = win.document.createElement('div');
    win.document.body.appendChild(host);
    const ctrl = R.createMessageRenderController({
      scope: 'zhiyu', contextId: 'ctx_16', conversationId: 'chat_16', messageId: 'msg_16', messageRevision: pres.messageRevision, container: host, rawContent: rawMsg.content
    });
    const rRes = ctrl.renderMessagePresentation(pres);
    assert.equal(rRes.rendered, true);
    const instId = rRes.interactionInstanceIds[0];
    assert.ok(instId);

    rt.resetMutationCounts();
    const actRes = I.dispatchComponentAction({
      protocolVersion: 1,
      eventId: 'ev_mem_only',
      componentInstanceId: instId,
      componentGeneration: 1,
      action: 'open',
      target: 'mem-p',
      payload: null
    }, { scope: 'zhiyu', contextId: 'ctx_16', conversationId: 'chat_16', messageId: 'msg_16' });
    assert.equal(actRes.ok, true);
    assert.equal(rawMsg.content, '正文 [PANEL]');
    const counts = rt.getMutationCounts();
    assert.equal(counts.memoryWriteCount, 0);
    assert.equal(counts.dbChatPutCount, 0);
    assert.equal(counts.dbConfigPutCount, 0);
    ctrl.disposeMessageRenderer();
  } finally {
    rt.dispose();
  }
});

// =========================================================================
// 17. 消息编辑后旧组件实例与旧代次事件失效
// =========================================================================
await runTest('17. 消息编辑后旧组件实例代次递进并拒收旧事件', async () => {
  const rt = createTestRuntime();
  try {
    const { win } = rt;
    const I = win.AiWorkspaceRegexInteraction;
    const P = win.AiWorkspaceRegexMessagePipeline;
    const R = win.AiWorkspaceRegexRenderer;
    const S = win.AiWorkspaceRegex;

    await S.createRegexRule('zhiyu', {
      name: '卡片17',
      enabled: true,
      pattern: '\\[CARD\\]',
      replacement: '<div data-aiw-component-id="card-x"></div>'
    });
    R.setScopeRenderEnabled('zhiyu', true);

    const host = win.document.createElement('div');
    win.document.body.appendChild(host);

    const msgV1 = { id: 'm17', role: 'assistant', content: '[CARD]', messageRevision: 'r1' };
    const pres1 = await P.prepareMessagePresentation({ scope: 'zhiyu', contextId: 'ctx_17', conversationId: 'c17', messageId: 'm17', messageRevision: 'r1', message: msgV1 });
    const ctrl = R.createMessageRenderController({ scope: 'zhiyu', contextId: 'ctx_17', conversationId: 'c17', messageId: 'm17', container: host });
    const res1 = ctrl.renderMessagePresentation(pres1);
    const id1 = res1.interactionInstanceIds[0];
    assert.ok(I.dispatchComponentAction({ protocolVersion: 1, eventId: 'e17_a', componentInstanceId: id1, componentGeneration: 1, action: 'open', target: 'card-x', payload: null }, { scope: 'zhiyu', contextId: 'ctx_17', conversationId: 'c17', messageId: 'm17' }).ok);

    const msgV2 = { id: 'm17', role: 'assistant', content: '[CARD]', messageRevision: 'r2' };
    const pres2 = await P.prepareMessagePresentation({ scope: 'zhiyu', contextId: 'ctx_17', conversationId: 'c17', messageId: 'm17', messageRevision: 'r2', message: msgV2 });
    ctrl.renderMessagePresentation(pres2);

    assert.equal(I.getComponentInteractionState(id1).expandedTargets.length, 0);
    const lateOldEdit = I.dispatchComponentAction({
      protocolVersion: 1, eventId: 'e17_old', componentInstanceId: id1, componentGeneration: 1, action: 'open', target: 'card-x', payload: null
    }, { scope: 'zhiyu', contextId: 'ctx_17', conversationId: 'c17', messageId: 'm17' });
    assert.equal(lateOldEdit.ok, false);
    assert.equal(lateOldEdit.errorCode, I.ERROR_CODES.STALE_INSTANCE);
    ctrl.disposeMessageRenderer();
  } finally {
    rt.dispose();
  }
});

// =========================================================================
// 18. AI 消息重新生成后旧交互实例注销，不保留错误旧状态
// =========================================================================
await runTest('18. AI 消息重新生成后旧交互实例注销并重置为新实例', async () => {
  const rt = createTestRuntime();
  try {
    const { win } = rt;
    const I = win.AiWorkspaceRegexInteraction;
    const P = win.AiWorkspaceRegexMessagePipeline;
    const R = win.AiWorkspaceRegexRenderer;
    const S = win.AiWorkspaceRegex;

    await S.createRegexRule('zhiyu', {
      name: '重生成卡片',
      enabled: true,
      pattern: '\\[REGEN:([^\\]]+)\\]',
      replacement: '<div data-aiw-component-id="regen-$1"></div>'
    });
    R.setScopeRenderEnabled('zhiyu', true);

    const host = win.document.createElement('div');
    win.document.body.appendChild(host);
    const msg1 = { id: 'm18', role: 'assistant', content: '[REGEN:v1]', messageRevision: 'regen_1' };
    const pres1 = await P.prepareMessagePresentation({ scope: 'zhiyu', contextId: 'ctx_18', conversationId: 'c18', messageId: 'm18', messageRevision: 'regen_1', message: msg1 });
    const ctrl1 = R.createMessageRenderController({ scope: 'zhiyu', contextId: 'ctx_18', conversationId: 'c18', messageId: 'm18', messageRevision: 'regen_1', container: host });
    const r1 = ctrl1.renderMessagePresentation(pres1);
    const oldId = r1.interactionInstanceIds[0];
    assert.equal(I.dispatchComponentAction({ protocolVersion: 1, eventId: 'e18_1', componentInstanceId: oldId, componentGeneration: 1, action: 'open', target: 'regen-v1', payload: null }, { scope: 'zhiyu', contextId: 'ctx_18', conversationId: 'c18', messageId: 'm18' }).ok, true);

    // 重新生成时作废旧控制器并创建新渲染控制器
    ctrl1.disposeMessageRenderer();
    assert.equal(I.getComponentInteractionState(oldId), null);

    const msg2 = { id: 'm18', role: 'assistant', content: '[REGEN:v2]', messageRevision: 'regen_2' };
    const pres2 = await P.prepareMessagePresentation({ scope: 'zhiyu', contextId: 'ctx_18', conversationId: 'c18', messageId: 'm18', messageRevision: 'regen_2', message: msg2 });
    const ctrl2 = R.createMessageRenderController({ scope: 'zhiyu', contextId: 'ctx_18', conversationId: 'c18', messageId: 'm18', messageRevision: 'regen_2', container: host });
    const r2 = ctrl2.renderMessagePresentation(pres2);
    const newId = r2.interactionInstanceIds[0];
    assert.notEqual(newId, oldId);
    assert.equal(I.getComponentInteractionState(newId).expandedTargets.length, 0);
    ctrl2.disposeMessageRenderer();
  } finally {
    rt.dispose();
  }
});

// =========================================================================
// 19. AI 消息删除后旧交互实例清理并拒收迟到事件
// =========================================================================
await runTest('19. AI 消息删除后旧交互实例清理并拒收迟到事件', async () => {
  const rt = createTestRuntime();
  try {
    const I = rt.win.AiWorkspaceRegexInteraction;
    const reg = I.registerComponentInstance({
      scope: 'dream', contextId: 'dream_story_stage_s19', conversationId: 's19', messageId: 'm19', html: '<div data-aiw-component-id="del-panel"></div>'
    });
    assert.equal(I.disposeMessageInstances('dream', 's19', 'm19', 'dream_story_stage_s19'), 1);
    assert.equal(I.getComponentInteractionState(reg.instanceId), null);
    const late = I.dispatchComponentAction({
      protocolVersion: 1, eventId: 'e19_late', componentInstanceId: reg.instanceId, componentGeneration: 1, action: 'open', target: 'del-panel', payload: null
    }, { scope: 'dream', contextId: 'dream_story_stage_s19', contextToken: reg.identity.contextToken, conversationId: 's19', messageId: 'm19' });
    assert.equal(late.ok, false);
    assert.equal(late.errorCode, I.ERROR_CODES.INSTANCE_NOT_FOUND);
  } finally {
    rt.dispose();
  }
});

// =========================================================================
// 20. 切换知屿对话或切换织梦故事会话后清理旧上下文交互实例
// =========================================================================
await runTest('20. 切换知屿对话或织梦故事会话后清理旧会话交互实例并拒绝旧事件', async () => {
  const rt = createTestRuntime();
  try {
    const I = rt.win.AiWorkspaceRegexInteraction;
    const z1 = I.registerComponentInstance({ scope: 'zhiyu', contextId: 'zhiyu_stage_main', conversationId: 'chat_A', messageId: 'mz1', html: '<div data-aiw-component-id="za"></div>' });
    const z2 = I.registerComponentInstance({ scope: 'zhiyu', contextId: 'zhiyu_stage_main', conversationId: 'chat_B', messageId: 'mz2', html: '<div data-aiw-component-id="zb"></div>' });
    const d1 = I.registerComponentInstance({ scope: 'dream', contextId: 'dream_story_stage_s1', conversationId: 's1', messageId: 'md1', html: '<div data-aiw-component-id="da"></div>' });

    assert.equal(I.disposeConversationInstances('zhiyu', 'chat_A', 'zhiyu_stage_main'), 1);
    assert.equal(I.getComponentInteractionState(z1.instanceId), null);
    assert.ok(I.getComponentInteractionState(z2.instanceId));
    assert.equal(I.disposeConversationInstances('dream', 's1', 'dream_story_stage_s1'), 1);
    assert.equal(I.getComponentInteractionState(d1.instanceId), null);

    const lateZ = I.dispatchComponentAction({
      protocolVersion: 1, eventId: 'lz1', componentInstanceId: z1.instanceId, componentGeneration: 1, action: 'open', target: 'za', payload: null
    }, { scope: 'zhiyu', contextId: 'zhiyu_stage_main', contextToken: z1.identity.contextToken, conversationId: 'chat_A', messageId: 'mz1' });
    assert.equal(lateZ.ok, false);
    assert.equal(lateZ.errorCode, I.ERROR_CODES.INSTANCE_NOT_FOUND);
  } finally {
    rt.dispose();
  }
});

// =========================================================================
// 21. 退出知屿/织梦或关闭测试开关后销毁上下文并完整释放状态
// =========================================================================
await runTest('21. 退出知屿/织梦或关闭测试开关后销毁上下文与作用域实例', async () => {
  const rt = createTestRuntime();
  try {
    const I = rt.win.AiWorkspaceRegexInteraction;
    const z1 = I.registerComponentInstance({ scope: 'zhiyu', contextId: 'zhiyu_stage_main', conversationId: 'chat_X', messageId: 'mzx', html: '<div data-aiw-component-id="zx"></div>' });
    const d1 = I.registerComponentInstance({ scope: 'dream', contextId: 'dream_story_stage_sX', conversationId: 'sX', messageId: 'mdx', html: '<div data-aiw-component-id="dx"></div>' });

    assert.equal(I.disposeInteractionContext('dream_story_stage_sX'), 1);
    assert.equal(I.getComponentInteractionState(d1.instanceId), null);
    const lateDream = I.dispatchComponentAction({
      protocolVersion: 1, eventId: 'ld1', componentInstanceId: d1.instanceId, componentGeneration: 1, action: 'open', target: 'dx', payload: null
    }, { scope: 'dream', contextId: 'dream_story_stage_sX', contextToken: d1.identity.contextToken, conversationId: 'sX', messageId: 'mdx' });
    assert.equal(lateDream.ok, false);
    assert.equal(lateDream.errorCode, I.ERROR_CODES.INSTANCE_NOT_FOUND);

    assert.equal(I.disposeInteractionContext('zhiyu_stage_main'), 1);
    assert.equal(I.getComponentInteractionState(z1.instanceId), null);
    assert.equal(I.getRuntimeStateSnapshot().activeInstanceCount, 0);
  } finally {
    rt.dispose();
  }
});

// =========================================================================
// 22. ruleEpoch 规则代次变更时重新校准组件交互权限并拒收旧事件
// =========================================================================
await runTest('22. ruleEpoch 变更后重刷同步递增值代次并拒收旧代次事件', async () => {
  const rt = createTestRuntime();
  try {
    const { win } = rt;
    const I = win.AiWorkspaceRegexInteraction;
    const P = win.AiWorkspaceRegexMessagePipeline;
    const R = win.AiWorkspaceRegexRenderer;
    const S = win.AiWorkspaceRegex;

    const r1 = await S.createRegexRule('zhiyu', {
      name: '规则A',
      enabled: true,
      pattern: '\\[STATUS\\]',
      replacement: '<div data-aiw-component-id="sbox"></div>'
    });
    R.setScopeRenderEnabled('zhiyu', true);

    const host = win.document.createElement('div');
    win.document.body.appendChild(host);
    const msg = { id: 'm22', role: 'assistant', content: '[STATUS]' };
    const pres1 = await P.prepareMessagePresentation({ scope: 'zhiyu', contextId: 'ctx_22', conversationId: 'c22', messageId: 'm22', message: msg });
    const ctrl = R.createMessageRenderController({ scope: 'zhiyu', contextId: 'ctx_22', conversationId: 'c22', messageId: 'm22', messageRevision: pres1.messageRevision, container: host });
    const render1 = ctrl.renderMessagePresentation(pres1);
    const instId = render1.interactionInstanceIds[0];
    const gen1 = I.getComponentInstance(instId).identity.componentGeneration;
    assert.equal(gen1, 1);

    assert.equal(I.dispatchComponentAction({
      protocolVersion: 1, eventId: 'e22_1', componentInstanceId: instId, componentGeneration: 1, action: 'open', target: 'sbox', payload: null
    }, { scope: 'zhiyu', contextId: 'ctx_22', conversationId: 'c22', messageId: 'm22' }).ok, true);

    // 变更作用域内启用规则触发 ruleEpoch 递增（即使当前组件自身输出文本碰巧未变）
    await S.createRegexRule('zhiyu', {
      name: '规则B',
      enabled: true,
      pattern: '\\[EXTRA\\]',
      replacement: '<b>extra</b>'
    });
    const pres2 = await P.prepareMessagePresentation({ scope: 'zhiyu', contextId: 'ctx_22', conversationId: 'c22', messageId: 'm22', message: msg });
    assert.notEqual(pres2.ruleEpoch, pres1.ruleEpoch);

    ctrl.renderMessagePresentation(pres2);
    const gen2 = I.getComponentInstance(instId).identity.componentGeneration;
    assert.equal(gen2, 2);
    // 状态因规则变更重置，且 gen=1 旧事件被 STALE_INSTANCE 拒收
    assert.equal(I.getComponentInteractionState(instId).expandedTargets.length, 0);
    const oldEpochEv = I.dispatchComponentAction({
      protocolVersion: 1, eventId: 'e22_stale', componentInstanceId: instId, componentGeneration: 1, action: 'open', target: 'sbox', payload: null
    }, { scope: 'zhiyu', contextId: 'ctx_22', conversationId: 'c22', messageId: 'm22' });
    assert.equal(oldEpochEv.ok, false);
    assert.equal(oldEpochEv.errorCode, I.ERROR_CODES.STALE_INSTANCE);

    ctrl.disposeMessageRenderer();
  } finally {
    rt.dispose();
  }
});

// =========================================================================
// 23. 全局 CSS (styleRevision) 变更重建 srcdoc 时保持合法交互状态且不触发动作
// =========================================================================
await runTest('23. 全局 CSS styleRevision 更新重建 srcdoc 时保持当前组件临时状态且不误触发动作', async () => {
  const rt = createTestRuntime();
  try {
    const { win } = rt;
    const I = win.AiWorkspaceRegexInteraction;
    const P = win.AiWorkspaceRegexMessagePipeline;
    const R = win.AiWorkspaceRegexRenderer;
    const S = win.AiWorkspaceRegex;

    await S.createRegexRule('dream', {
      name: 'HUD卡片',
      enabled: true,
      pattern: '\\[HUD\\]',
      replacement: '<div class="hud" data-aiw-component-id="hud-card"><div data-aiw-action="select-tab" data-aiw-tab="hud-map"></div></div>'
    });
    await S.saveRegexGlobalCss('dream', { enabled: true, css: '.hud { padding: 8px; }' });
    R.setScopeRenderEnabled('dream', true);

    const host = win.document.createElement('div');
    win.document.body.appendChild(host);
    const msg = { id: 'm23', role: 'assistant', content: '[HUD]', messageRevision: 'rev23' };
    const pres = await P.prepareMessagePresentation({ scope: 'dream', contextId: 'ctx_23', conversationId: 's23', messageId: 'm23', messageRevision: 'rev23', message: msg });
    const ctrl = R.createMessageRenderController({ scope: 'dream', contextId: 'ctx_23', conversationId: 's23', messageId: 'm23', messageRevision: 'rev23', container: host });
    const res1 = ctrl.renderMessagePresentation(pres);
    const styleRev1 = ctrl.getState().styleRevision;
    const instId = res1.interactionInstanceIds[0];
    assert.ok(instId);

    // 玩家先展开 hud-card 并选中 hud-map
    assert.equal(I.dispatchComponentAction({
      protocolVersion: 1, eventId: 'd23_1', componentInstanceId: instId, componentGeneration: 1, action: 'open', target: 'hud-card', payload: null
    }, { scope: 'dream', contextId: 'ctx_23', conversationId: 's23', messageId: 'm23' }).ok, true);
    assert.equal(I.dispatchComponentAction({
      protocolVersion: 1, eventId: 'd23_2', componentInstanceId: instId, componentGeneration: 1, action: 'select-tab', target: null, payload: { tabId: 'hud-map' }
    }, { scope: 'dream', contextId: 'ctx_23', conversationId: 's23', messageId: 'm23' }).ok, true);

    // 更新全局 CSS（styleRevision 递增），重刷同一展示结果
    await S.saveRegexGlobalCss('dream', { enabled: true, css: '.hud { padding: 16px; border-radius: 12px; }' });
    const res2 = ctrl.renderMessagePresentation(pres);
    assert.equal(res2.interactionInstanceIds[0], instId);
    assert.notEqual(ctrl.getState().styleRevision, styleRev1);

    const stateAfterCss = I.getComponentInteractionState(instId);
    assert.equal(stateAfterCss.expandedTargets.includes('hud-card'), true);
    assert.equal(stateAfterCss.activeTab, 'hud-map');
    assert.equal(I.getComponentInstance(instId).identity.componentGeneration, 1);

    ctrl.disposeMessageRenderer();
  } finally {
    rt.dispose();
  }
});

// =========================================================================
// 24. 流式输出阶段保留未重建组件状态、替换时清理旧实例绑定新实例
// =========================================================================
await runTest('24. 流式渲染未重建组件保留状态，替换组件清理旧实例绑定新实例且规则变更拒收旧事件', async () => {
  const rt = createTestRuntime();
  try {
    const { win } = rt;
    const I = win.AiWorkspaceRegexInteraction;
    const P = win.AiWorkspaceRegexMessagePipeline;
    const R = win.AiWorkspaceRegexRenderer;
    const S = win.AiWorkspaceRegex;

    await S.createRegexRule('zhiyu', {
      name: '流式组件',
      enabled: true,
      pattern: '\\[COMP:([^\\]]+)\\]',
      replacement: '<div data-aiw-component-id="stream-$1">内容-$1</div>'
    });
    R.setScopeRenderEnabled('zhiyu', true);

    const host = win.document.createElement('div');
    win.document.body.appendChild(host);
    const ctrl = R.createMessageRenderController({
      scope: 'zhiyu', contextId: 'ctx_24', conversationId: 'c24', messageId: 'm24', messageRevision: 'srev1', container: host
    });

    // 第一段流式输出：组件已完成闭合
    const s1 = ctrl.renderStreamingSnapshotView({
      rawContent: '[COMP:a] 正在继续输出...',
      displayContent: '<div data-aiw-component-id="stream-a">内容-a</div>',
      streamingTailText: ' 正在继续输出...',
      ruleEpoch: S.getRegexRuleEpoch('zhiyu')
    });
    assert.equal(s1.rendered, true);
    const idA = s1.interactionInstanceIds[0];
    assert.ok(idA);
    assert.equal(I.dispatchComponentAction({
      protocolVersion: 1, eventId: 's24_open', componentInstanceId: idA, componentGeneration: 1, action: 'open', target: 'stream-a', payload: null
    }, { scope: 'zhiyu', contextId: 'ctx_24', conversationId: 'c24', messageId: 'm24' }).ok, true);

    // 后续追加纯文本尾巴：组件未重建，原实例与展开状态完整保留
    const s2 = ctrl.renderStreamingSnapshotView({
      rawContent: '[COMP:a] 正在继续输出更多正文',
      displayContent: '<div data-aiw-component-id="stream-a">内容-a</div>',
      streamingTailText: ' 正在继续输出更多正文',
      ruleEpoch: S.getRegexRuleEpoch('zhiyu')
    });
    assert.equal(s2.interactionInstanceIds[0], idA);
    assert.equal(ctrl.getState().iframeReuseCount >= 1, true);
    assert.equal(I.getComponentInteractionState(idA).expandedTargets.includes('stream-a'), true);

    // 流式纠偏替换该组件内容：旧实例被注销，绑定新实例
    const s3 = ctrl.renderStreamingSnapshotView({
      rawContent: '[COMP:b] 结尾',
      displayContent: '<div data-aiw-component-id="stream-b">内容-b</div>',
      streamingTailText: ' 结尾',
      ruleEpoch: S.getRegexRuleEpoch('zhiyu')
    });
    const idB = s3.interactionInstanceIds[0];
    assert.ok(idB);
    assert.notEqual(idB, idA);
    assert.equal(I.getComponentInteractionState(idA), null);

    // 流式期间若规则代次发生变更，旧代次事件遭拒收
    await S.createRegexRule('zhiyu', { name: '流式追加规则', enabled: true, pattern: '\\[NONE\\]', replacement: 'x' });
    const s4 = ctrl.renderStreamingSnapshotView({
      rawContent: '[COMP:b] 结尾2',
      displayContent: '<div data-aiw-component-id="stream-b">内容-b</div>',
      streamingTailText: ' 结尾2',
      ruleEpoch: S.getRegexRuleEpoch('zhiyu')
    });
    assert.equal(s4.interactionInstanceIds[0], idB);
    const staleStreamEv = I.dispatchComponentAction({
      protocolVersion: 1, eventId: 's24_stale', componentInstanceId: idB, componentGeneration: 1, action: 'open', target: 'stream-b', payload: null
    }, { scope: 'zhiyu', contextId: 'ctx_24', conversationId: 'c24', messageId: 'm24' });
    assert.equal(staleStreamEv.ok, false);
    assert.equal(staleStreamEv.errorCode, I.ERROR_CODES.STALE_INSTANCE);

    ctrl.disposeMessageRenderer();
  } finally {
    rt.dispose();
  }
});

// =========================================================================
// 25. 多组件同消息共存时交互实例与目标权限互不干扰
// =========================================================================
await runTest('25. 同消息多组件共存时交互实例、目标权限与状态严格隔离', async () => {
  const rt = createTestRuntime();
  try {
    const { win } = rt;
    const I = win.AiWorkspaceRegexInteraction;
    const P = win.AiWorkspaceRegexMessagePipeline;
    const R = win.AiWorkspaceRegexRenderer;
    const S = win.AiWorkspaceRegex;

    await S.createRegexRule('zhiyu', {
      name: '双组件',
      enabled: true,
      pattern: '\\[TWO\\]',
      replacement: '<div data-aiw-component-id="comp-left">L</div>\n正文隔断\n<div data-aiw-component-id="comp-right">R</div>'
    });
    R.setScopeRenderEnabled('zhiyu', true);

    const host = win.document.createElement('div');
    win.document.body.appendChild(host);
    const msg = { id: 'm25', role: 'assistant', content: '[TWO]' };
    const pres = await P.prepareMessagePresentation({ scope: 'zhiyu', contextId: 'ctx_25', conversationId: 'c25', messageId: 'm25', message: msg });
    const ctrl = R.createMessageRenderController({ scope: 'zhiyu', contextId: 'ctx_25', conversationId: 'c25', messageId: 'm25', container: host });
    const res = ctrl.renderMessagePresentation(pres);

    assert.equal(res.interactionInstanceIds.length, 2);
    const [leftId, rightId] = res.interactionInstanceIds;
    const trusted = { scope: 'zhiyu', contextId: 'ctx_25', conversationId: 'c25', messageId: 'm25' };

    assert.equal(I.dispatchComponentAction({
      protocolVersion: 1, eventId: 'e25_l', componentInstanceId: leftId, componentGeneration: 1, action: 'open', target: 'comp-left', payload: null
    }, trusted).ok, true);

    const crossTarget = I.dispatchComponentAction({
      protocolVersion: 1, eventId: 'e25_cross', componentInstanceId: leftId, componentGeneration: 1, action: 'open', target: 'comp-right', payload: null
    }, trusted);
    assert.equal(crossTarget.ok, false);
    assert.equal(crossTarget.errorCode, I.ERROR_CODES.TARGET_OUT_OF_SCOPE);
    assert.equal(I.getComponentInteractionState(rightId).expandedTargets.length, 0);

    ctrl.disposeMessageRenderer();
  } finally {
    rt.dispose();
  }
});

// =========================================================================
// 26. 保持 iframe sandbox="" 与 script-src 'none' CSP 未被放宽
// =========================================================================
await runTest('26. 保持 iframe 空 sandbox 与 CSP script-src none 零放宽', async () => {
  const rt = createTestRuntime();
  try {
    const { win } = rt;
    const P = win.AiWorkspaceRegexMessagePipeline;
    const R = win.AiWorkspaceRegexRenderer;
    const S = win.AiWorkspaceRegex;

    await S.createRegexRule('zhiyu', {
      name: '安全卡片',
      enabled: true,
      pattern: '\\[SEC\\]',
      replacement: '<div data-aiw-component-id="sec-1"><div data-aiw-action="open" data-aiw-target="sec-1">触发</div></div>'
    });
    R.setScopeRenderEnabled('zhiyu', true);

    const host = win.document.createElement('div');
    win.document.body.appendChild(host);
    const pres = await P.prepareMessagePresentation({ scope: 'zhiyu', contextId: 'ctx_26', conversationId: 'c26', messageId: 'm26', message: { id: 'm26', role: 'assistant', content: '[SEC]' } });
    const ctrl = R.createMessageRenderController({ scope: 'zhiyu', contextId: 'ctx_26', conversationId: 'c26', messageId: 'm26', container: host });
    ctrl.renderMessagePresentation(pres);

    const iframe = host.querySelector('iframe.aiw-regex-comp-iframe');
    assert.ok(iframe);
    assert.equal(iframe.getAttribute('sandbox'), '');
    assert.equal(iframe.getAttribute('referrerpolicy'), 'no-referrer');
    assert.equal(iframe.srcdoc.includes("script-src 'none'"), true);
    assert.equal(iframe.srcdoc.includes('allow-scripts'), false);
    ctrl.disposeMessageRenderer();
  } finally {
    rt.dispose();
  }
});

// =========================================================================
// 27. runDevProtocolVerification 独立开发验证入口正常工作且不写正式规则或 UI
// =========================================================================
await runTest('27. 独立开发测试验证入口 runDevProtocolVerification 完整自检通过', async () => {
  const rt = createTestRuntime();
  try {
    const I = rt.win.AiWorkspaceRegexInteraction;
    const res = I.runDevProtocolVerification();
    assert.equal(res.ok, true);
    assert.equal(res.steps.register, true);
    assert.equal(res.steps.open, true);
    assert.equal(res.steps.close, true);
    assert.equal(res.steps.selectTab, true);
    assert.equal(res.steps.rejectIllegalAction, true);
    assert.equal(res.steps.disposed, true);
    assert.equal(res.steps.rejectLateEvent, true);
    assert.equal(I.getRuntimeStateSnapshot().activeInstanceCount, 0);
  } finally {
    rt.dispose();
  }
});

// =========================================================================
// 28. 若 AiWorkspaceRegexInteraction 缺失，消息渲染器与安全隔离正常降级且无报错
// =========================================================================
await runTest('28. AiWorkspaceRegexInteraction 缺失时正式渲染安全降级且零异常', async () => {
  const rt = createTestRuntime({ skipInteractionModule: true });
  try {
    const { win } = rt;
    assert.equal(win.AiWorkspaceRegexInteraction, undefined);

    const P = win.AiWorkspaceRegexMessagePipeline;
    const R = win.AiWorkspaceRegexRenderer;
    const S = win.AiWorkspaceRegex;
    await S.createRegexRule('zhiyu', {
      name: '普通卡片',
      enabled: true,
      pattern: '\\[SAFE\\]',
      replacement: '<div data-aiw-component-id="c28">纯静态安全降级内容</div>'
    });
    R.setScopeRenderEnabled('zhiyu', true);

    const host = win.document.createElement('div');
    win.document.body.appendChild(host);
    const pres = await P.prepareMessagePresentation({
      scope: 'zhiyu', contextId: 'ctx_28', conversationId: 'c28', messageId: 'm28', message: { id: 'm28', role: 'assistant', content: '[SAFE]' }
    });
    const ctrl = R.createMessageRenderController({
      scope: 'zhiyu', contextId: 'ctx_28', conversationId: 'c28', messageId: 'm28', container: host
    });
    const res = ctrl.renderMessagePresentation(pres);
    assert.equal(res.rendered, true);
    assert.equal(res.mode, 'mixed');
    assert.ok(host.querySelector('iframe.aiw-regex-comp-iframe'));
    assert.deepEqual(Array.from(res.interactionInstanceIds), []);
    ctrl.disposeMessageRenderer();
  } finally {
    rt.dispose();
  }
});

console.log(`\nPhase 10.6.1 Interaction Protocol Suite Summary: ${passedCount}/28 passed.`);
