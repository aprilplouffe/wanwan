// tests/ai-workspace-regex-renderer.test.mjs
// 知屿 / 织梦正则系统 第十阶段（10.3）HTML 组件正式渲染、安全隔离与知屿/织梦聊天集成自动化测试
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

async function waitUntil(predicate, timeoutMs = 1500, stepMs = 15) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    if (predicate()) return true;
    await sleep(stepMs);
  }
  return !!predicate();
}

// ============================================================
// 测试环境构造器：真实 JSDOM + 真实 DOMPurify 3.5.1 + Worker 模拟器
// ============================================================
function createTestRuntime(options = {}) {
  const dom = new JSDOM('<!DOCTYPE html><html><head></head><body><div id="app"></div></body></html>', {
    url: 'http://localhost/',
    runScripts: 'outside-only'
  });

  const configStore = new Map();
  const dbMock = {
    config: {
      async get(key) {
        return configStore.get(key);
      },
      async put(record) {
        configStore.set(record.key, structuredClone(record));
        return record.key;
      },
      async delete(key) {
        configStore.delete(key);
      }
    },
    chats: {
      async get() { return null; },
      async put() {},
      async delete() {},
      toCollection() { return { toArray: async () => [] }; }
    },
    characters: {
      toCollection() { return { toArray: async () => [] }; }
    },
    memories: {
      where() { return { toArray: async () => [] }; }
    },
    messages: {
      where() { return { toArray: async () => [] }; }
    }
  };

  const workerSource = readRepoFile('js/ai-workspace-regex-worker.js');
  const workerStats = {
    createdCount: 0,
    terminatedCount: 0,
    activeWorkers: new Set(),
    messageDelayMs: Number(options.workerDelayMs) || 0,
    delayByInputMatch: null
  };

  class SimulatedWorker {
    constructor(url) {
      this.url = url;
      this.onmessage = null;
      this.onerror = null;
      this._terminated = false;
      this._pendingTimers = new Set();

      workerStats.createdCount += 1;
      workerStats.activeWorkers.add(this);

      let currentRequestMsg = null;
      const workerSelf = {
        postMessage: (payload) => {
          if (this._terminated) return;
          let delay = Number(workerStats.messageDelayMs) || 0;
          if (typeof workerStats.delayByInputMatch === 'function' && currentRequestMsg) {
            const custom = workerStats.delayByInputMatch(currentRequestMsg);
            if (typeof custom === 'number' && custom >= 0) delay = custom;
          }
          const t = setTimeout(() => {
            this._pendingTimers.delete(t);
            if (this._terminated) return;
            if (typeof this.onmessage === 'function') {
              this.onmessage({ data: structuredClone(payload) });
            }
          }, delay);
          this._pendingTimers.add(t);
        }
      };

      const workerCtx = vm.createContext({ self: workerSelf });
      vm.runInContext(workerSource, workerCtx, { filename: 'ai-workspace-regex-worker.js' });
      this._workerSelf = workerSelf;
      this._setCurrentMsg = (m) => { currentRequestMsg = m; };
    }

    postMessage(msg) {
      if (this._terminated) return;
      const cloned = structuredClone(msg);
      this._setCurrentMsg(cloned);
      if (typeof this._workerSelf.onmessage === 'function') {
        this._workerSelf.onmessage({ data: cloned });
      }
    }

    terminate() {
      if (this._terminated) return;
      this._terminated = true;
      workerStats.terminatedCount += 1;
      workerStats.activeWorkers.delete(this);
      for (const t of this._pendingTimers) clearTimeout(t);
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
  if (!win.navigator.clipboard) {
    Object.defineProperty(win.navigator, 'clipboard', {
      value: { writeText: async () => {} },
      configurable: true
    });
  }
  win.openPage = (el) => {
    const app = win.document.getElementById('app') || win.document.body;
    app.appendChild(el);
  };
  win.closePage = (id) => {
    const el = win.document.getElementById(id);
    if (el) el.remove();
  };

  // 用于检测主窗口是否意外出现任何动态 <script> 或外链 <img> DOM
  const observedHostMutations = [];
  const mutObs = new win.MutationObserver((records) => {
    for (const rec of records) {
      for (const node of rec.addedNodes) {
        if (!node || node.nodeType !== 1) continue;
        const tag = String(node.tagName || '').toLowerCase();
        if (tag === 'img' || tag === 'script') {
          observedHostMutations.push({
            tag,
            src: node.getAttribute('src') || '',
            insideIframe: false
          });
        }
        if (node.querySelectorAll) {
          node.querySelectorAll('img, script').forEach((child) => {
            observedHostMutations.push({
              tag: String(child.tagName || '').toLowerCase(),
              src: child.getAttribute('src') || '',
              insideIframe: false
            });
          });
        }
      }
    }
  });
  mutObs.observe(win.document.documentElement, { childList: true, subtree: true });

  const ctx = dom.getInternalVMContext();
  const scriptOrder = [];
  if (!options.omitDOMPurify) {
    scriptOrder.push('js/dompurify.min.js');
  }
  scriptOrder.push(
    'js/ai-workspace-storage.js',
    'js/ai-workspace-ai.js',
    'js/ai-workspace-regex-tools.js',
    'js/ai-workspace-regex-test.js',
    'js/ai-workspace-regex-preview.js',
    'js/ai-workspace-regex-engine.js',
    'js/ai-workspace-regex-message-pipeline.js',
    'js/ai-workspace-regex-renderer.js',
    'js/ai-workspace-settings.js',
    'js/ai-workspace.js'
  );

  for (const file of scriptOrder) {
    vm.runInContext(readRepoFile(file), ctx, { filename: file });
  }

  return {
    dom,
    win,
    doc: win.document,
    Storage: win.AiWorkspaceStorage,
    Regex: win.AiWorkspaceRegex,
    Preview: win.AiWorkspaceRegexPreview,
    Engine: win.AiWorkspaceRegexEngine,
    Pipeline: win.AiWorkspaceRegexMessagePipeline,
    Renderer: win.AiWorkspaceRegexRenderer,
    Workspace: win.AiWorkspace,
    showAiWorkspacePage: win.showAiWorkspacePage,
    dbMock,
    configStore,
    workerStats,
    observedHostMutations,
    cleanup() {
      try { mutObs.disconnect(); } catch (_) {}
      try { dom.window.close(); } catch (_) {}
    }
  };
}

function simpleMarkdownFallback(text) {
  const escaped = String(text == null ? '' : text)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
  return '<div class="aiw-md"><p>' + escaped + '</p></div>';
}

async function prepareGenuinePresentation(rt, {
  scope,
  contextId = 'test_ctx',
  conversationId = 'c1',
  messageId = 'm1',
  rawContent = '触发原文',
  displayContent = '',
  pattern = '^[\\s\\S]*$',
  replacementOverride = null
}) {
  const repl = replacementOverride != null
    ? replacementOverride
    : String(displayContent == null ? '' : displayContent).replace(/\$/g, '$$$$');
  const rule = await rt.Regex.createRegexRule(scope, {
    name: '测试夹具规则_' + messageId,
    pattern,
    flags: '',
    replacement: repl,
    enabled: true
  });
  const pres = await rt.Pipeline.prepareMessagePresentation({
    scope,
    contextId,
    conversationId,
    messageId,
    message: {
      id: messageId,
      role: 'assistant',
      content: String(rawContent)
    }
  });
  return {
    pres,
    ruleId: rule.id,
    cleanup: () => rt.Regex.deleteRegexRule(scope, rule.id)
  };
}

function assertStrictIframeSandbox(iframe) {
  assert.equal(iframe.getAttribute('sandbox'), '');
  assert.equal(iframe.getAttribute('referrerpolicy'), 'no-referrer');
  assert.equal(iframe.getAttribute('loading'), 'lazy');
  const srcdoc = iframe.getAttribute('srcdoc') || iframe.srcdoc || '';
  assert.ok(srcdoc.includes('Content-Security-Policy'));
  assert.ok(srcdoc.includes("default-src 'none'"));
  assert.ok(srcdoc.includes("script-src 'none'"));
  return srcdoc;
}

const results = [];
async function runTest(name, fn) {
  try {
    await fn();
    results.push({ name, passed: true });
    console.log('✓ ' + name);
  } catch (err) {
    results.push({ name, passed: false, error: err });
    console.error('✗ ' + name);
    console.error(err);
  }
}

// ============================================================
// 一、开发测试开关默认关闭与主窗口保护基线
// ============================================================
await runTest('1. 默认开关状态必须为 { zhiyu: false, dream: false } 且正式聊天不挂载组件 iframe', async () => {
  const rt = createTestRuntime();
  try {
    const flags = rt.Renderer.getTestFlags();
    assert.equal(flags.zhiyu, false);
    assert.equal(flags.dream, false);
    assert.equal(rt.Renderer.isScopeRenderEnabled('zhiyu'), false);
    assert.equal(rt.Renderer.isScopeRenderEnabled('dream'), false);
    assert.equal(rt.Renderer.isScopeRenderEnabled('other'), false);

    // 创建知屿启用正则规则和聊天消息
    await rt.Regex.createRegexRule('zhiyu', {
      name: '卡片规则',
      pattern: '\\[card:(.*?)\\]',
      flags: 'g',
      replacement: '<div class="card">$1</div>',
      enabled: true
    });
    const chat = await rt.Storage.createChat({
      title: '默认关闭测试对话',
      messages: [
        { id: 'u1', role: 'user', content: '你好 [card:用户]', createdAt: 1000 },
        { id: 'a1', role: 'assistant', content: '[card:测试内容]', createdAt: 2000 }
      ]
    });

    await rt.showAiWorkspacePage();
    await rt.Workspace.loadChatIntoState(rt.doc.getElementById('ai-workspace-page'), chat.id);
    await sleep(60);

    const msgList = rt.doc.getElementById('aiw-message-list');
    assert.ok(msgList, '应存在消息列表容器');
    assert.equal(msgList.querySelectorAll('iframe').length, 0, '开关关闭时绝不能渲染任何组件 iframe');
    assert.ok(msgList.textContent.includes('[card:测试内容]'), '应保留常规 Markdown 原样文本展示');
    assert.equal(rt.Renderer.getGlobalRuntimeMetrics().activeIframeCount, 0);
  } finally {
    rt.cleanup();
  }
});

// ============================================================
// 二、15 项正则组件功能渲染场景（真实 DOMPurify + Renderer + Pipeline）
// ============================================================
await runTest('2. 功能场景 1-8：文字改色/中文引号/静态与动态状态栏/手机气泡/短期记忆/长期记忆/单消息多组件', async () => {
  const rt = createTestRuntime();
  try {
    const scenarios = [
      {
        label: '1. 文字改色美化',
        html: '<span style="color:#ec4899;font-weight:600;">高亮台词</span>',
        expectInSrcdoc: ['color: #ec4899', '高亮台词'],
        compact: true
      },
      {
        label: '2. 中文引号对话美化',
        html: '<span class="dlg-quote" style="color:#c026d3;font-style:italic;">“今晚月色真美。”</span>',
        expectInSrcdoc: ['dlg-quote', '“今晚月色真美。”'],
        compact: true
      },
      {
        label: '3. 静态时间状态栏',
        html: '<div class="stat-bar"><span>地点：旧书店</span> · <span>20:45</span></div>',
        expectInSrcdoc: ['stat-bar', '地点：旧书店', '20:45'],
        compact: false
      },
      {
        label: '4. 动态 XML 风格状态栏',
        html: '<section class="hud-panel" data-role="status"><div>好感度 82%</div><div>心情：平静</div></section>',
        expectInSrcdoc: ['hud-panel', '好感度 82%', '心情：平静'],
        compact: false
      },
      {
        label: '5. 手机聊天气泡组件',
        html: '<div class="phone-wrap"><div class="bubble-left">在吗？</div><div class="bubble-right">一直都在。</div></div>',
        expectInSrcdoc: ['phone-wrap', 'bubble-left', '在吗？', '一直都在。'],
        compact: false
      },
      {
        label: '6. 短期记忆卡片 (<details>)',
        html: '<details class="mem-card"><summary>短期记忆（本轮摘要）</summary><div>约定周六下午见面。</div></details>',
        expectInSrcdoc: ['<details', '<summary>', '短期记忆（本轮摘要）', '约定周六下午见面。'],
        compact: false
      },
      {
        label: '7. 长期记忆卡片 (<details>)',
        html: '<details class="ltm-card" open><summary>长期记忆（第 2 卷）</summary><ul><li>共同修好了旧时钟</li></ul></details>',
        expectInSrcdoc: ['<details', '长期记忆（第 2 卷）', '共同修好了旧时钟'],
        compact: false
      }
    ];

    for (let i = 0; i < scenarios.length; i++) {
      const sc = scenarios[i];
      const host = rt.doc.createElement('div');
      rt.doc.body.appendChild(host);
      const fix = await prepareGenuinePresentation(rt, {
        scope: 'zhiyu',
        contextId: 'ctx_sc_' + i,
        conversationId: 'conv_sc',
        messageId: 'msg_' + i,
        rawContent: '原文_' + i,
        displayContent: sc.html
      });
      const ctrl = rt.Renderer.createMessageRenderController({
        scope: 'zhiyu',
        contextId: 'ctx_sc_' + i,
        conversationId: 'conv_sc',
        messageId: 'msg_' + i,
        messageRevision: fix.pres.messageRevision,
        container: host,
        rawContent: '原文_' + i,
        renderFallbackMarkdown: simpleMarkdownFallback
      });
      const res = ctrl.renderMessagePresentation(fix.pres);
      assert.equal(res.rendered, true, sc.label + ' 应渲染成功');
      assert.equal(res.componentCount, 1, sc.label + ' 应生成 1 个组件 iframe');
      const iframes = host.querySelectorAll('iframe.aiw-regex-comp-iframe');
      assert.equal(iframes.length, 1);
      const srcdoc = assertStrictIframeSandbox(iframes[0]);
      for (const token of sc.expectInSrcdoc) {
        assert.ok(srcdoc.includes(token), sc.label + ' srcdoc 应包含: ' + token);
      }
      assert.equal(iframes[0].classList.contains('is-compact'), sc.compact, sc.label + ' 紧凑类名符合预期');
      ctrl.disposeMessageRenderer();
      await fix.cleanup();
      host.remove();
    }

    // 8. 单消息多组件同时展示
    const multiHost = rt.doc.createElement('div');
    rt.doc.body.appendChild(multiHost);
    const multiHtml = [
      '<div class="top-hud">状态栏A</div>',
      '<details><summary>记忆折叠</summary><p>内容B</p></details>',
      '<div class="phone-card">手机气泡C</div>'
    ].join('\n\n');
    const multiFix = await prepareGenuinePresentation(rt, {
      scope: 'zhiyu',
      contextId: 'ctx_multi',
      conversationId: 'conv_multi',
      messageId: 'msg_multi',
      rawContent: 'raw',
      displayContent: multiHtml
    });
    const multiCtrl = rt.Renderer.createMessageRenderController({
      scope: 'zhiyu',
      contextId: 'ctx_multi',
      conversationId: 'conv_multi',
      messageId: 'msg_multi',
      messageRevision: multiFix.pres.messageRevision,
      container: multiHost,
      rawContent: 'raw',
      renderFallbackMarkdown: simpleMarkdownFallback
    });
    const multiRes = multiCtrl.renderMessagePresentation(multiFix.pres);
    assert.equal(multiRes.rendered, true);
    assert.equal(multiRes.componentCount, 3);
    const mFrames = multiHost.querySelectorAll('iframe.aiw-regex-comp-iframe');
    assert.equal(mFrames.length, 3);
    assert.ok(mFrames[0].srcdoc.includes('状态栏A'));
    assert.ok(mFrames[1].srcdoc.includes('记忆折叠'));
    assert.ok(mFrames[2].srcdoc.includes('手机气泡C'));
    multiCtrl.disposeMessageRenderer();
    await multiFix.cleanup();
    multiHost.remove();
  } finally {
    rt.cleanup();
  }
});

await runTest('3. 功能场景 9-15：Markdown与HTML混排顺序/表格/多行/正文过滤保留与清空/代码块保护/局部CSS隔离', async () => {
  const rt = createTestRuntime();
  try {
    // 9. 混排顺序 + 10. HTML表格 + 11. 多行内容 + 14. 代码块保护 + 15. 局部CSS
    const host = rt.doc.createElement('div');
    rt.doc.body.appendChild(host);
    const ctrl = rt.Renderer.createMessageRenderController({
      scope: 'dream',
      contextId: 'ctx_mix',
      conversationId: 'story_1',
      messageId: 'dm_1',
      messageRevision: 'rev_1',
      container: host,
      rawContent: '原文',
      renderFallbackMarkdown: simpleMarkdownFallback
    });

    const mixedDisplay = [
      '第一段普通叙述文本。',
      '',
      '<style>.card{color:#2563eb;padding:8px;}\n.row{font-weight:bold;}</style>',
      '<div class="card">\n  <div class="row">多行状态卡片</div>\n</div>',
      '',
      '中间段落包含行内代码 `<div class="not-a-component">示例</div>` 应当保持代码。',
      '',
      '```html',
      '<div class="fenced-html">围栏代码块内不得执行或变组件</div>',
      '```',
      '',
      '<table><thead><tr><th>属性</th><th>数值</th></tr></thead><tbody><tr><td>体力</td><td>95</td></tr></tbody></table>',
      '',
      '结尾普通总结段落。'
    ].join('\n');

    const headStylesBefore = rt.doc.head.querySelectorAll('style').length;
    const mixFix = await prepareGenuinePresentation(rt, {
      scope: 'dream',
      contextId: 'ctx_mix',
      conversationId: 'story_1',
      messageId: 'dm_1',
      rawContent: '原文',
      displayContent: mixedDisplay
    });
    ctrl.disposeMessageRenderer();
    const mixCtrl = rt.Renderer.createMessageRenderController({
      scope: 'dream',
      contextId: 'ctx_mix',
      conversationId: 'story_1',
      messageId: 'dm_1',
      messageRevision: mixFix.pres.messageRevision,
      container: host,
      rawContent: '原文',
      renderFallbackMarkdown: simpleMarkdownFallback
    });
    const res = mixCtrl.renderMessagePresentation(mixFix.pres);

    assert.equal(res.rendered, true);
    assert.equal(res.mode, 'mixed');
    assert.equal(res.componentCount, 2, '只应把多行卡片+table变成2个组件，围栏和行内代码不得误判');

    // 验证宿主 head 没有注入组件 <style>
    assert.equal(rt.doc.head.querySelectorAll('style').length, headStylesBefore);

    // 验证节点保持严格文档顺序
    const topChildren = Array.from(host.children);
    assert.equal(topChildren[0].className, 'aiw-regex-md-chunk');
    assert.ok(topChildren[0].textContent.includes('第一段普通叙述文本'));
    assert.equal(topChildren[1].className, 'aiw-regex-comp-slot');
    assert.equal(topChildren[2].className, 'aiw-regex-md-chunk');
    assert.ok(topChildren[2].textContent.includes('围栏代码块内不得执行或变组件'));
    assert.ok(topChildren[2].textContent.includes('not-a-component'));
    assert.equal(topChildren[3].className, 'aiw-regex-comp-slot');
    assert.equal(topChildren[4].className, 'aiw-regex-md-chunk');
    assert.ok(topChildren[4].textContent.includes('结尾普通总结段落'));

    const cardSrcdoc = assertStrictIframeSandbox(topChildren[1].querySelector('iframe'));
    assert.ok(cardSrcdoc.includes('.card') && cardSrcdoc.includes('color: #2563eb') && cardSrcdoc.includes('padding: 8px'));
    assert.ok(cardSrcdoc.includes('多行状态卡片'));
    const tableSrcdoc = assertStrictIframeSandbox(topChildren[3].querySelector('iframe'));
    assert.ok(tableSrcdoc.includes('<table>') && tableSrcdoc.includes('体力'));

    // 展开/收起高度按钮交互与禁用宿主副作用校验
    const expandBtn = topChildren[1].querySelector('.aiw-regex-comp-expand-btn');
    assert.ok(expandBtn);
    assert.equal(topChildren[1].classList.contains('is-expanded'), false);
    expandBtn.click();
    assert.equal(topChildren[1].classList.contains('is-expanded'), true);
    assert.equal(expandBtn.getAttribute('aria-expanded'), 'true');

    mixCtrl.disposeMessageRenderer();
    await mixFix.cleanup();

    // 12 & 13. 内容过滤（保留正文 vs 过滤后合法空字符串 ""）
    const filterHost = rt.doc.createElement('div');
    rt.doc.body.appendChild(filterHost);
    const filterRule = await rt.Regex.createRegexRule('zhiyu', {
      name: '思考标签过滤',
      pattern: '<think>[\\s\\S]*?<\\/think>',
      flags: 'g',
      replacement: '',
      enabled: true
    });

    const partialPres = await rt.Pipeline.prepareMessagePresentation({
      scope: 'zhiyu',
      contextId: 'ctx_filter',
      conversationId: 'c_f',
      messageId: 'm_f1',
      message: { id: 'm_f1', role: 'assistant', content: '<think>内部推理</think>你好世界' }
    });
    const filterCtrl1 = rt.Renderer.createMessageRenderController({
      scope: 'zhiyu',
      contextId: 'ctx_filter',
      conversationId: 'c_f',
      messageId: 'm_f1',
      messageRevision: partialPres.messageRevision,
      container: filterHost,
      rawContent: '<think>内部推理</think>你好世界',
      renderFallbackMarkdown: simpleMarkdownFallback
    });
    const partialRes = filterCtrl1.renderMessagePresentation(partialPres);
    assert.equal(partialRes.mode, 'markdown');
    assert.ok(filterHost.textContent.includes('你好世界'));
    assert.equal(filterHost.textContent.includes('内部推理'), false);
    filterCtrl1.disposeMessageRenderer();

    const emptyPres = await rt.Pipeline.prepareMessagePresentation({
      scope: 'zhiyu',
      contextId: 'ctx_filter',
      conversationId: 'c_f',
      messageId: 'm_f2',
      message: { id: 'm_f2', role: 'assistant', content: '<think>内部推理</think>' }
    });
    const filterCtrl2 = rt.Renderer.createMessageRenderController({
      scope: 'zhiyu',
      contextId: 'ctx_filter',
      conversationId: 'c_f',
      messageId: 'm_f2',
      messageRevision: emptyPres.messageRevision,
      container: filterHost,
      rawContent: '<think>内部推理</think>',
      renderFallbackMarkdown: simpleMarkdownFallback
    });
    const emptyRes = filterCtrl2.renderMessagePresentation(emptyPres);
    assert.equal(emptyRes.rendered, true);
    assert.equal(emptyRes.mode, 'empty');
    assert.equal(filterHost.innerHTML, '', '合法过滤结果为空字符串 "" 时保持为空，不得回填原文');

    filterCtrl2.disposeMessageRenderer();
    await rt.Regex.deleteRegexRule('zhiyu', filterRule.id);
    host.remove();
    filterHost.remove();
  } finally {
    rt.cleanup();
  }
});

// ============================================================
// 三、19 项安全防护与资源上限对抗测试（全部基于真实 DOMPurify 3.5.1 + JSDOM）
// ============================================================
await runTest('4. 安全测试 1-13：XSS / 事件属性 / javascript: / iframe / SVG / MathML / CSS逃逸 / 零外链请求 / 表单 / 捕获注入 / 畸形HTML / mXSS', async () => {
  const rt = createTestRuntime();
  try {
    rt.observedHostMutations.length = 0;

    // 测试单个攻击向量：经真实 Pipeline -> Renderer -> DOMPurify 全链路净化或安全回退
    async function testAttackPayload(label, rawPayload, forbiddenSubstringsInSrcdoc = []) {
      const host = rt.doc.createElement('div');
      rt.doc.body.appendChild(host);
      const fix = await prepareGenuinePresentation(rt, {
        scope: 'zhiyu',
        contextId: 'sec_ctx',
        conversationId: 'sec_c',
        messageId: 'sec_m_' + label.slice(0, 6),
        rawContent: '原始纯文本安全占位',
        displayContent: rawPayload
      });
      const ctrl = rt.Renderer.createMessageRenderController({
        scope: 'zhiyu',
        contextId: 'sec_ctx',
        conversationId: 'sec_c',
        messageId: fix.pres.messageId,
        messageRevision: fix.pres.messageRevision,
        container: host,
        rawContent: '原始纯文本安全占位',
        renderFallbackMarkdown: simpleMarkdownFallback
      });

      const res = ctrl.renderMessagePresentation(fix.pres);
      assert.equal(res.rendered, true, label + ' 必须安全渲染或安全回退');

      const iframes = host.querySelectorAll('iframe');
      if (iframes.length > 0) {
        const srcdoc = assertStrictIframeSandbox(iframes[0]);
        for (const bad of forbiddenSubstringsInSrcdoc) {
          assert.equal(srcdoc.toLowerCase().includes(bad.toLowerCase()), false, label + ' srcdoc 不得残留: ' + bad);
        }
        // 在 srcdoc 的 body 段再检查不得存在任何 <script、事件属性、javascript:、img src
        const bodyPart = srcdoc.split('<body')[1] || '';
        assert.equal(/<script\b/i.test(bodyPart), false, label + ' body 不得含 script');
        assert.equal(/\son[a-z]+\s*=/i.test(bodyPart), false, label + ' body 不得含内联事件属性');
        assert.equal(/javascript\s*:/i.test(bodyPart), false, label + ' body 不得含 javascript: 协议');
      } else {
        // 如果走降级回退，容器内必须只含有转义后的纯文本 Markdown，绝不可有未转义危险节点
        assert.equal(host.querySelectorAll('script, iframe, img, svg, math, form, object, embed').length, 0, label + ' 回退区不可出现真实危险 DOM');
      }
      ctrl.disposeMessageRenderer();
      await fix.cleanup();
      host.remove();
      return res;
    }

    // 1. <script> 注入
    await testAttackPayload('S1. script注入', '<div class="c">ok<script>window.__xss=1</script></div>', ['window.__xss', '<script>ok']);
    // 2. onclick / onerror / onload
    await testAttackPayload('S2. 事件属性注入', '<div onclick="alert(1)" onload="fetch(2)"><span onerror="x()">hi</span></div>', ['onclick', 'onload', 'onerror', 'alert(1)']);
    // 3. javascript: URL
    await testAttackPayload('S3. javascript:协议', '<div><a href="javascript:alert(1)">点我</a></div>', ['javascript:alert', 'href=']);
    // 4. 嵌套 iframe / srcdoc
    await testAttackPayload('S4. 嵌套iframe注入', '<div><iframe src="https://evil.test" srcdoc="<script>1</script>"></iframe>内容</div>', ['evil.test', '<iframe']);
    // 5. 危险 SVG 与 MathML
    await testAttackPayload('S5. SVG/MathML注入', '<div><svg onload="alert(1)"><circle/></svg><math><mtext><img></mtext></math>文本</div>', ['<svg', '<math', '<circle', 'onload=']);
    // 6. CSS @import
    const s6 = await testAttackPayload('S6. CSS @import', '<style>@import url("https://evil.test/x.css"); .a{color:red}</style><div class="a">hi</div>', ['evil.test', '@import']);
    assert.equal(s6.mode === 'fallback' || s6.rendered, true);
    // 7. CSS url(...) 与 \75\72\6c / 注释绕过
    await testAttackPayload('S7a. CSS url()', '<style>.b{background:url(https://evil.test/bg.png)}</style><div class="b">x</div>', ['evil.test', 'url(']);
    await testAttackPayload('S7b. CSS逃逸绕过', '<style>.b{background:\\75\\72\\6c(https://evil.test/track)}</style><div class="b">x</div>', ['evil.test']);
    await testAttackPayload('S7c. CSS注释逃逸', '<style>.b{background:u/*x*/rl(https://evil.test/track)}</style><div class="b">x</div>', ['evil.test']);

    // 8. 外部 <img> 预处理期间绝不产生真实 DOM img.src（零网络预加载验证）
    const imgRes = await testAttackPayload('S8. 外部img零请求拦截', '<div class="pic"><img src="https://evil.example/pixel.png" alt="追踪图"></div>', ['<img', 'src="https://evil.example']);
    assert.equal(imgRes.mode, 'mixed');
    const hostImgs = rt.observedHostMutations.filter((m) => m.tag === 'img');
    assert.equal(hostImgs.length, 0, '任何外链 <img> 在清理前绝不能挂载到宿主 DOM 触发预加载');
    const hostScripts = rt.observedHostMutations.filter((m) => m.tag === 'script');
    assert.equal(hostScripts.length, 0, '宿主 DOM 绝不能出现动态 <script>');

    // 9. 外部 @font-face
    await testAttackPayload('S9. 外部字体拦截', '<style>@font-face{font-family:Evil;src:url(https://evil.test/a.woff2)}</style><div>text</div>', ['evil.test', '@font-face']);
    // 10. 表单 / button formaction
    await testAttackPayload('S10. form/input拦截', '<div class="box"><form action="https://evil.test"><input name="pw"><button formaction="https://evil.test">Go</button></form>安全正文</div>', ['<form', '<input', '<button', 'formaction']);

    // 11. 恶意捕获变量 $1 注入经过 Engine -> Pipeline -> Renderer 全链路净化
    await rt.Regex.createRegexRule('zhiyu', {
      name: '危险捕获测试规则',
      pattern: 'USER:(.*)',
      flags: '',
      replacement: '<div class="u-card">$1</div>',
      enabled: true
    });
    const injPres = await rt.Pipeline.prepareMessagePresentation({
      scope: 'zhiyu',
      contextId: 'sec_capture_ctx',
      conversationId: 'sec_conv',
      messageId: 'sec_cap_msg',
      message: {
        id: 'sec_cap_msg',
        role: 'assistant',
        content: 'USER:<img src="https://evil.test/x.png" onerror="alert(9)"><script>pwn()</script>正常文字'
      }
    });
    const capHost = rt.doc.createElement('div');
    rt.doc.body.appendChild(capHost);
    const capCtrl = rt.Renderer.createMessageRenderController({
      scope: 'zhiyu',
      contextId: 'sec_capture_ctx',
      conversationId: 'sec_conv',
      messageId: 'sec_cap_msg',
      messageRevision: injPres.messageRevision,
      container: capHost,
      rawContent: injPres.rawContent,
      renderFallbackMarkdown: simpleMarkdownFallback
    });
    capCtrl.renderMessagePresentation(injPres);
    const capFrame = capHost.querySelector('iframe');
    assert.ok(capFrame);
    const capSrcdoc = assertStrictIframeSandbox(capFrame);
    assert.ok(capSrcdoc.includes('正常文字'));
    assert.equal(capSrcdoc.includes('<img'), false);
    assert.equal(capSrcdoc.includes('src="https://evil.test'), false);
    assert.equal(capSrcdoc.includes('onerror'), false);
    assert.equal(capSrcdoc.includes('pwn()'), false);
    capCtrl.disposeMessageRenderer();
    capHost.remove();

    // 12. 畸形未闭合 HTML 不得吞掉整段对话，降级为纯文本安全展示
    const malformedHost = rt.doc.createElement('div');
    rt.doc.body.appendChild(malformedHost);
    const malFix = await prepareGenuinePresentation(rt, {
      scope: 'zhiyu',
      contextId: 'sec_mal_ctx',
      conversationId: 'sec_mal_c',
      messageId: 'sec_mal_m',
      rawContent: '<div class="broken">未闭合文本 后续正常正文',
      displayContent: '<div class="broken">未闭合文本 后续正常正文'
    });
    const malCtrl = rt.Renderer.createMessageRenderController({
      scope: 'zhiyu',
      contextId: 'sec_mal_ctx',
      conversationId: 'sec_mal_c',
      messageId: 'sec_mal_m',
      messageRevision: malFix.pres.messageRevision,
      container: malformedHost,
      rawContent: '<div class="broken">未闭合文本 后续正常正文',
      renderFallbackMarkdown: simpleMarkdownFallback
    });
    const malRes = malCtrl.renderMessagePresentation(malFix.pres);
    assert.equal(malRes.mode, 'markdown');
    assert.equal(malformedHost.querySelectorAll('iframe').length, 0);
    assert.ok(malformedHost.textContent.includes('后续正常正文'));
    malCtrl.disposeMessageRenderer();
    await malFix.cleanup();
    malformedHost.remove();

    // 13. mXSS 嵌套变种（noscript + template + 实体混淆）
    await testAttackPayload(
      'S13. mXSS 二阶解析复核',
      '<div><noscript><p title="</noscript><img src=x onerror=alert(1)>"></noscript><template><script>evil()</script></template>正常部分</div>',
      ['onerror', 'alert(1)', 'evil()', '<noscript', '<template']
    );
  } finally {
    rt.cleanup();
  }
});

await runTest('5. 资源上限与边界测试 14-19：超长HTML / 过多DOM节点 / 极端像素与无限动画 / 跨作用域隔离 / 延迟陈旧结果 / >12组件回退 / 24活跃iframe淘汰不空白 / 无DOMPurify回退', async () => {
  const rt = createTestRuntime();
  try {
    // 14. 超大 HTML 回退（> 131072）
    const giantHost = rt.doc.createElement('div');
    rt.doc.body.appendChild(giantHost);
    const giantRaw = '超大内容原文保护' + 'A'.repeat(45000);
    const giantFix = await prepareGenuinePresentation(rt, {
      scope: 'zhiyu',
      contextId: 'lim_ctx',
      conversationId: 'lim_c',
      messageId: 'lim_giant',
      rawContent: giantRaw,
      replacementOverride: '<div>$&$&$&</div>'
    });
    const giantCtrl = rt.Renderer.createMessageRenderController({
      scope: 'zhiyu',
      contextId: 'lim_ctx',
      conversationId: 'lim_c',
      messageId: 'lim_giant',
      messageRevision: giantFix.pres.messageRevision,
      container: giantHost,
      rawContent: giantRaw,
      renderFallbackMarkdown: simpleMarkdownFallback
    });
    const giantRes = giantCtrl.renderMessagePresentation(giantFix.pres);
    assert.equal(giantRes.mode, 'fallback');
    assert.equal(giantRes.reason, 'DISPLAY_INPUT_OVER_LIMIT');
    assert.ok(giantHost.textContent.includes('超大内容原文保护'));
    giantCtrl.disposeMessageRenderer();
    await giantFix.cleanup();
    giantHost.remove();

    // 15a. 过多 DOM 节点回退（> 2000）
    const nodesHost = rt.doc.createElement('div');
    rt.doc.body.appendChild(nodesHost);
    const nodesRaw = '超多节点回退文本' + '<span>a</span>'.repeat(800);
    const nodesFix = await prepareGenuinePresentation(rt, {
      scope: 'zhiyu',
      contextId: 'lim_ctx',
      conversationId: 'lim_c',
      messageId: 'lim_nodes',
      rawContent: nodesRaw,
      pattern: '超多节点回退文本([\\s\\S]*)',
      replacementOverride: '<div>$1$1$1</div>'
    });
    const nodesCtrl = rt.Renderer.createMessageRenderController({
      scope: 'zhiyu',
      contextId: 'lim_ctx',
      conversationId: 'lim_c',
      messageId: 'lim_nodes',
      messageRevision: nodesFix.pres.messageRevision,
      container: nodesHost,
      rawContent: nodesRaw,
      renderFallbackMarkdown: simpleMarkdownFallback
    });
    const nodesRes = nodesCtrl.renderMessagePresentation(nodesFix.pres);
    assert.equal(nodesRes.mode, 'fallback');
    assert.ok(nodesHost.textContent.includes('超多节点回退文本'));
    nodesCtrl.disposeMessageRenderer();
    await nodesFix.cleanup();
    nodesHost.remove();

    // 15b. 极端像素与无限动画限制
    const cssLimitRes = rt.Renderer.sanitizeAndBuildComponentSpec(
      '<style>.big{width:99999px;padding:99999px;animation:spin 1s infinite;}</style><div class="big">样式限幅</div>',
      rt.doc.body
    );
    assert.equal(cssLimitRes.ok, true);
    assert.equal(cssLimitRes.srcdoc.includes('99999px'), false, '极端像素必须被限幅拦截');
    assert.equal(cssLimitRes.srcdoc.includes('infinite'), false, '禁止无限动画');

    // 16 & 17. 跨作用域拒绝与过期/已销毁控制器拒绝陈旧异步结果
    const isoHost = rt.doc.createElement('div');
    rt.doc.body.appendChild(isoHost);
    const dreamPresFix = await prepareGenuinePresentation(rt, {
      scope: 'dream',
      contextId: 'ctx_iso',
      conversationId: 'conv_iso',
      messageId: 'msg_iso',
      rawContent: '安全原始文本',
      displayContent: '<div>跨作用域内容</div>'
    });
    const isoCtrl = rt.Renderer.createMessageRenderController({
      scope: 'zhiyu',
      contextId: 'ctx_iso',
      conversationId: 'conv_iso',
      messageId: 'msg_iso',
      messageRevision: dreamPresFix.pres.messageRevision,
      container: isoHost,
      rawContent: '安全原始文本',
      renderFallbackMarkdown: simpleMarkdownFallback
    });
    const crossScopeReject = isoCtrl.renderMessagePresentation(dreamPresFix.pres);
    assert.equal(crossScopeReject.rendered, false);
    assert.equal(crossScopeReject.reason, 'SCOPE_MISMATCH');
    await dreamPresFix.cleanup();

    const zhiyuLaterFix = await prepareGenuinePresentation(rt, {
      scope: 'zhiyu',
      contextId: 'ctx_iso',
      conversationId: 'conv_iso',
      messageId: 'msg_iso',
      rawContent: '安全原始文本',
      displayContent: '<div>迟到内容</div>'
    });
    isoCtrl.disposeMessageRenderer();
    const afterDispose = isoCtrl.renderMessagePresentation(zhiyuLaterFix.pres);
    assert.equal(afterDispose.rendered, false);
    assert.equal(afterDispose.reason, 'CONTROLLER_DISPOSED');
    await zhiyuLaterFix.cleanup();
    isoHost.remove();

    // 18. 单条超过 12 个组件整条回退（不半截渲染）
    const overCompHost = rt.doc.createElement('div');
    rt.doc.body.appendChild(overCompHost);
    const thirteenCards = Array.from({ length: 13 }, (_, idx) => `<div class="c">卡片${idx}</div>`).join('\n\n');
    const overCompFix = await prepareGenuinePresentation(rt, {
      scope: 'zhiyu',
      contextId: 'ctx_over_comp',
      conversationId: 'c_oc',
      messageId: 'm_oc',
      rawContent: '13组件安全原文',
      displayContent: thirteenCards
    });
    const overCompCtrl = rt.Renderer.createMessageRenderController({
      scope: 'zhiyu',
      contextId: 'ctx_over_comp',
      conversationId: 'c_oc',
      messageId: 'm_oc',
      messageRevision: overCompFix.pres.messageRevision,
      container: overCompHost,
      rawContent: '13组件安全原文',
      renderFallbackMarkdown: simpleMarkdownFallback
    });
    const overCompRes = overCompCtrl.renderMessagePresentation(overCompFix.pres);
    assert.equal(overCompRes.mode, 'fallback');
    assert.equal(overCompRes.reason, 'COMPONENT_COUNT_OVER_LIMIT');
    assert.equal(overCompHost.querySelectorAll('iframe').length, 0);
    assert.ok(overCompHost.textContent.includes('13组件安全原文'));
    overCompCtrl.disposeMessageRenderer();
    await overCompFix.cleanup();
    overCompHost.remove();

    // 19a. 全局活跃 iframe 上限 24：渲染 26 个消息后旧组件淘汰回退且不得变空白
    const rule26 = await rt.Regex.createRegexRule('zhiyu', {
      name: '批量26组件规则',
      pattern: 'MSG:(.*)',
      flags: '',
      replacement: '<div class="c">组件_$1</div>',
      enabled: true
    });
    const hosts26 = [];
    const ctrls26 = [];
    for (let i = 0; i < 26; i++) {
      const h = rt.doc.createElement('div');
      rt.doc.body.appendChild(h);
      hosts26.push(h);
      const p26 = await rt.Pipeline.prepareMessagePresentation({
        scope: 'zhiyu',
        contextId: 'ctx_cap24',
        conversationId: 'conv_cap24',
        messageId: 'm_' + i,
        message: { id: 'm_' + i, role: 'assistant', content: 'MSG:消息原文_' + i }
      });
      const ctrl = rt.Renderer.createMessageRenderController({
        scope: 'zhiyu',
        contextId: 'ctx_cap24',
        conversationId: 'conv_cap24',
        messageId: 'm_' + i,
        messageRevision: p26.messageRevision,
        container: h,
        rawContent: 'MSG:消息原文_' + i,
        renderFallbackMarkdown: simpleMarkdownFallback
      });
      ctrls26.push(ctrl);
      ctrl.renderMessagePresentation(p26);
    }
    assert.ok(rt.Renderer.getGlobalRuntimeMetrics().activeIframeCount <= 24, '全局活跃 iframe 数绝不可超过 24');
    // 最旧的 2 个应当已降级为可见原文 Markdown，绝不为空白
    assert.equal(hosts26[0].querySelectorAll('iframe').length, 0);
    assert.ok(hosts26[0].textContent.includes('消息原文_0'), '被淘汰的旧消息必须回退为可见原文');
    assert.equal(hosts26[25].querySelectorAll('iframe').length, 1);
    ctrls26.forEach((c) => c.disposeMessageRenderer());
    hosts26.forEach((h) => h.remove());
    await rt.Regex.deleteRegexRule('zhiyu', rule26.id);
    assert.equal(rt.Renderer.getGlobalRuntimeMetrics().activeIframeCount, 0);
  } finally {
    rt.cleanup();
  }

  // 19b. 缺少 DOMPurify 时安全拒绝组件渲染并回退
  const rtNoPurify = createTestRuntime({ omitDOMPurify: true });
  try {
    const spec = rtNoPurify.Renderer.sanitizeAndBuildComponentSpec('<div class="x">hi</div>', rtNoPurify.doc.body);
    assert.equal(spec.ok, false);
    assert.equal(spec.reason, 'DOMPURIFY_UNAVAILABLE');
  } finally {
    rtNoPurify.cleanup();
  }
});

// ============================================================
// 四、知屿 & 织梦真实聊天流程与生命周期接入集成测试
// ============================================================
await runTest('6. 知屿实时受控开关开启与完整生命周期（不处理用户/流式消息、保留操作按钮、原文零污染、规则热刷新、删改重生成、切换/关闭、关开关恢复）', async () => {
  const rt = createTestRuntime({ workerDelayMs: 12 });
  try {
    const rule = await rt.Regex.createRegexRule('zhiyu', {
      name: '状态卡片美化',
      pattern: '\\[STATUS:(.*?)\\]',
      flags: 'g',
      replacement: '<div class="zy-status">状态：$1</div>',
      enabled: true
    });
    // 创建织梦同名干扰规则，验证绝不串入知屿
    await rt.Regex.createRegexRule('dream', {
      name: '织梦专用规则',
      pattern: '\\[STATUS:(.*?)\\]',
      flags: 'g',
      replacement: '<div class="dm-leak">织梦串台:$1</div>',
      enabled: true
    });

    const chat1 = await rt.Storage.createChat({
      title: '知屿集成测试对话1',
      messages: [
        { id: 'u1', role: 'user', content: '用户发送 [STATUS:不应被美化] <img src=x onerror=alert(1)>', createdAt: 1000 },
        { id: 'a1', role: 'assistant', content: '前半段叙述。\n\n[STATUS:正常运转]\n\n后半段补充。', model: 'test-model', createdAt: 2000 }
      ]
    });
    const chat2 = await rt.Storage.createChat({
      title: '知屿集成测试对话2',
      messages: [
        { id: 'c2_a1', role: 'assistant', content: '第二段对话[STATUS:已切换]', model: 'test-model', createdAt: 3000 }
      ]
    });
    await rt.showAiWorkspacePage();
    await rt.Workspace.loadChatIntoState(rt.doc.getElementById('ai-workspace-page'), chat1.id);

    // 默认关闭：无 iframe
    assert.equal(rt.doc.querySelectorAll('#aiw-message-list iframe').length, 0);

    // 校验流式输出未完成消息绝不被正式管线处理
    const streamAdapted = rt.Pipeline.adaptZhiyuMessage({ id: 'a_stream', role: 'assistant', content: '[STATUS:未完成]', streaming: true });
    assert.equal(streamAdapted.supported, false);
    assert.equal(streamAdapted.skipCode, 'STREAMING_DEFERRED');

    // 显式开启知屿开发测试开关
    rt.Renderer.setScopeRenderEnabled('zhiyu', true);
    const renderedOk = await waitUntil(() => rt.doc.querySelectorAll('#aiw-message-list iframe').length === 1);
    assert.equal(renderedOk, true, '开启开关后完整 AI 消息应异步渲染出 1 个隔离 iframe');

    // 验证用户消息不被处理成 iframe
    const userRow = rt.doc.querySelector('.aiw-msg-row[data-msg-id="u1"]');
    assert.equal(userRow.querySelectorAll('iframe').length, 0, '用户消息不得执行正式正则');

    // 验证完整 AI 消息行结构和外部复制/重新生成/翻译/更多按钮完整保留
    const a1Row = rt.doc.querySelector('.aiw-msg-row[data-msg-id="a1"]');
    assert.ok(a1Row.querySelector('[data-msg-act="copy"]'));
    assert.ok(a1Row.querySelector('[data-msg-act="regen"]'));
    assert.ok(a1Row.querySelector('[data-msg-act="translate"]'));
    assert.ok(a1Row.querySelector('[data-msg-act="more"]'));

    const a1Frame = a1Row.querySelector('iframe.aiw-regex-comp-iframe');
    const a1Srcdoc = assertStrictIframeSandbox(a1Frame);
    assert.ok(a1Srcdoc.includes('状态：正常运转'));
    assert.equal(a1Srcdoc.includes('dm-leak'), false, '绝不可命中织梦作用域规则');

    // 验证数据库中原始消息 content 未被改写
    const persistedBefore = await rt.Storage.getChat(chat1.id);
    assert.equal(persistedBefore.messages.find((m) => m.id === 'a1').content, '前半段叙述。\n\n[STATUS:正常运转]\n\n后半段补充。');

    // 规则修改后自动基于原文重新调度（不是拿旧 displayContent 再跑一遍正则）
    await rt.Regex.updateRegexRule('zhiyu', rule.id, {
      replacement: '<section class="zy-v2">新版：$1</section>'
    });
    const ruleUpdatedOk = await waitUntil(() => {
      const f = rt.doc.querySelector('.aiw-msg-row[data-msg-id="a1"] iframe');
      return f && (f.srcdoc || '').includes('新版：正常运转');
    });
    assert.equal(ruleUpdatedOk, true, '规则更新后应基于不可变原文重渲染组件');

    // 切换对话后旧控制器和 iframe 清理并渲染新对话
    await rt.Workspace.loadChatIntoState(rt.doc.getElementById('ai-workspace-page'), chat2.id);
    const switchedOk = await waitUntil(() => {
      const f = rt.doc.querySelector('.aiw-msg-row[data-msg-id="c2_a1"] iframe');
      return f && (f.srcdoc || '').includes('新版：已切换');
    });
    assert.equal(switchedOk, true);
    assert.equal(rt.Renderer.getGlobalRuntimeMetrics().activeIframeCount, 1, '旧对话 iframe 必须被回收');

    // 测试编辑与删除消息后销毁旧组件
    await rt.Workspace.loadChatIntoState(rt.doc.getElementById('ai-workspace-page'), chat1.id);
    await waitUntil(() => rt.doc.querySelectorAll('#aiw-message-list iframe').length === 1);

    // 触发编辑消息：点击 more -> [data-menu-act="edit"] -> 保存修改
    rt.doc.querySelector('.aiw-msg-row[data-msg-id="a1"] [data-msg-act="more"]').click();
    await sleep(10);
    rt.doc.querySelector('[data-menu-act="edit"]').click();
    await sleep(10);
    const editTa = rt.doc.getElementById('aiw-edit-ta');
    editTa.value = '编辑后内容：[STATUS:更新态]';
    rt.doc.getElementById('aiw-ed-save').click();
    const editedOk = await waitUntil(() => {
      const f = rt.doc.querySelector('.aiw-msg-row[data-msg-id="a1"] iframe');
      return f && (f.srcdoc || '').includes('新版：更新态');
    });
    assert.equal(editedOk, true, '编辑后消息应重算新修订版组件');

    // 关闭开关后立刻恢复原始 Markdown 并清零 iframe
    rt.Renderer.setScopeRenderEnabled('zhiyu', false);
    await sleep(20);
    assert.equal(rt.doc.querySelectorAll('#aiw-message-list iframe').length, 0);
    assert.ok(rt.doc.querySelector('.aiw-msg-row[data-msg-id="a1"]').textContent.includes('[STATUS:更新态]'));
    assert.equal(rt.Renderer.getGlobalRuntimeMetrics().activeIframeCount, 0);

    // 重开并关闭整个知屿页面，确保状态完全清理
    rt.Renderer.setScopeRenderEnabled('zhiyu', true);
    await waitUntil(() => rt.doc.querySelectorAll('#aiw-message-list iframe').length === 1);
    rt.doc.getElementById('aiw-close-btn').click();
    await sleep(20);
    assert.equal(rt.Renderer.getGlobalRuntimeMetrics().activeIframeCount, 0, '退出页面后必须销毁全部活跃 iframe');
  } finally {
    rt.Renderer.setScopeRenderEnabled('zhiyu', false);
    rt.cleanup();
  }
});

await runTest('7. 织梦独立剧情对话受控接入与生命周期隔离测试（作用域隔离、不处理用户/流式、离开即销毁）', async () => {
  const rt = createTestRuntime({ workerDelayMs: 10 });
  try {
    await rt.Regex.createRegexRule('zhiyu', {
      name: '知屿干扰规则',
      pattern: '\\[SCENE:(.*?)\\]',
      flags: 'g',
      replacement: '<div class="zy-should-not-run">知屿:$1</div>',
      enabled: true
    });
    const dmRule = await rt.Regex.createRegexRule('dream', {
      name: '织梦剧情舞台卡片',
      pattern: '\\[SCENE:(.*?)\\]',
      flags: 'g',
      replacement: '<section class="dm-scene">剧情：$1</section>',
      enabled: true
    });

    const story = await rt.Storage.saveDreamStory({
      storyTitle: '夜雨回廊',
      roleName: '银杏',
      messages: [
        { id: 'du1', role: 'user', content: '我推开门 [SCENE:用户输入不处理]', createdAt: 1000 },
        { id: 'da1', role: 'assistant', content: '雨声落在檐角。\n\n[SCENE:廊灯初亮]', model: 'dream-model', createdAt: 2000 }
      ]
    });

    await rt.showAiWorkspacePage();
    // 打开侧栏进入织梦并打开该故事
    rt.doc.querySelector('.aiw-nav-item[data-nav="dream"]').click();
    await waitUntil(() => !!rt.doc.querySelector(`[data-dream-save-id="${story.id}"]`));
    rt.doc.querySelector(`[data-dream-save-id="${story.id}"]`).click();
    await waitUntil(() => !!rt.doc.getElementById('aiw-dream-story-main'));

    // 默认关闭状态：零 iframe
    assert.equal(rt.doc.querySelectorAll('#aiw-dream-story-main iframe').length, 0);

    // 仅开启 dream 测试开关（保持 zhiyu=false）
    rt.Renderer.setScopeRenderEnabled('dream', true);
    const dreamRendered = await waitUntil(() => rt.doc.querySelectorAll('#aiw-dream-story-main iframe').length === 1);
    assert.equal(dreamRendered, true, '织梦完整 AI 剧情消息应异步渲染出组件 iframe');

    assert.equal(rt.doc.querySelector('#aiw-dream-story-main [data-dream-msg-id="du1"]').querySelectorAll('iframe').length, 0);
    const dmAiRow = rt.doc.querySelector('#aiw-dream-story-main [data-dream-msg-id="da1"]');
    assert.ok(dmAiRow.querySelector('[data-dream-msg-act="copy"]'));
    assert.ok(dmAiRow.querySelector('[data-dream-msg-act="regen"]'));
    const dmSrcdoc = assertStrictIframeSandbox(dmAiRow.querySelector('iframe'));
    assert.ok(dmSrcdoc.includes('剧情：廊灯初亮'));
    assert.equal(dmSrcdoc.includes('zy-should-not-run'), false, '知屿规则绝不得影响织梦');

    // 验证织梦存储原文 untouched
    const savedStory = await rt.Storage.getDreamStory(story.id);
    assert.equal(savedStory.messages.find((m) => m.id === 'da1').content, '雨声落在檐角。\n\n[SCENE:廊灯初亮]');

    // 修改织梦规则自动刷新
    await rt.Regex.updateRegexRule('dream', dmRule.id, {
      replacement: '<article class="dm-v2">舞台v2：$1</article>'
    });
    const dmRuleUpdated = await waitUntil(() => {
      const f = rt.doc.querySelector('#aiw-dream-story-main [data-dream-msg-id="da1"] iframe');
      return f && (f.srcdoc || '').includes('舞台v2：廊灯初亮');
    });
    assert.equal(dmRuleUpdated, true);

    // 返回织梦首页必须清理活跃 iframe 与控制器
    rt.doc.getElementById('aiw-dream-story-back-btn').click();
    await sleep(30);
    assert.equal(rt.Renderer.getGlobalRuntimeMetrics().activeIframeCount, 0, '退出织梦剧情页后必须销毁所有 iframe');
    assert.deepEqual(Array.from(rt.Workspace.getRegexRenderState().dream.controllerIds), []);
  } finally {
    rt.Renderer.setScopeRenderEnabled('dream', false);
    rt.cleanup();
  }
});

// ============================================================
// 汇总输出
// ============================================================
const passedCount = results.filter((r) => r.passed).length;
const failedCount = results.length - passedCount;
console.log(`\n测试汇总：共 ${results.length} 组，通过 ${passedCount} 组，失败 ${failedCount} 组。`);
if (failedCount > 0) {
  process.exitCode = 1;
}
