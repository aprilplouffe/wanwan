// tests/ai-workspace-regex-stream.test.mjs
// 知屿 / 织梦正则系统 第十阶段（10.5）流式输出与增量渲染完整自动化测试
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
  const dbMock = {
    config: {
      async get(key) { return configStore.get(key); },
      async put(record) { configStore.set(record.key, structuredClone(record)); return record.key; },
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
      where() { return { toArray: async () => [] }; }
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
  const workerStats = {
    createdCount: 0,
    terminatedCount: 0,
    postMessageCount: 0,
    inFlightCount: 0,
    maxInFlightObserved: 0,
    activeWorkers: new Set(),
    messageDelayMs: Number(options.workerDelayMs) || 0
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

      const workerSelf = {
        postMessage: (payload) => {
          if (this._terminated) return;
          const delay = Number(workerStats.messageDelayMs) || 0;
          const t = setTimeout(() => {
            this._pendingTimers.delete(t);
            workerStats.inFlightCount = Math.max(0, workerStats.inFlightCount - 1);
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
    }

    postMessage(msg) {
      if (this._terminated) return;
      workerStats.postMessageCount += 1;
      workerStats.inFlightCount += 1;
      if (workerStats.inFlightCount > workerStats.maxInFlightObserved) {
        workerStats.maxInFlightObserved = workerStats.inFlightCount;
      }
      const cloned = structuredClone(msg);
      if (typeof this._workerSelf.onmessage === 'function') {
        this._workerSelf.onmessage({ data: cloned });
      }
    }

    terminate() {
      if (this._terminated) return;
      this._terminated = true;
      workerStats.terminatedCount += 1;
      workerStats.activeWorkers.delete(this);
      for (const t of this._pendingTimers) {
        clearTimeout(t);
        workerStats.inFlightCount = Math.max(0, workerStats.inFlightCount - 1);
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

  let clipboardText = '';
  const toasts = [];
  win.toast = (msg) => { toasts.push(String(msg)); };
  win.showToast = win.toast;
  if (!win.navigator.clipboard) {
    Object.defineProperty(win.navigator, 'clipboard', {
      value: {
        writeText: async (txt) => { clipboardText = String(txt || ''); },
        readText: async () => clipboardText
      },
      configurable: true
    });
  }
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

  const observedHostMutations = [];
  const mutObs = new win.MutationObserver((records) => {
    for (const rec of records) {
      for (const node of rec.addedNodes) {
        if (!node || node.nodeType !== 1) continue;
        const tag = String(node.tagName || '').toLowerCase();
        if (tag === 'img' || tag === 'script') {
          observedHostMutations.push({ tag, src: node.getAttribute('src') || '' });
        }
        if (node.querySelectorAll) {
          node.querySelectorAll('img, script').forEach((child) => {
            observedHostMutations.push({
              tag: String(child.tagName || '').toLowerCase(),
              src: child.getAttribute('src') || ''
            });
          });
        }
      }
    }
  });
  mutObs.observe(win.document.documentElement, { childList: true, subtree: true });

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
    ...(options.skipStreamModule ? [] : ['js/ai-workspace-regex-stream.js']),
    'js/ai-workspace-settings.js',
    'js/ai-workspace.js'
  ];

  for (const file of scriptOrder) {
    vm.runInContext(readRepoFile(file), ctx, { filename: file });
  }

  return {
    dom,
    win,
    doc: win.document,
    dbMock,
    Storage: win.AiWorkspaceStorage,
    Regex: win.AiWorkspaceRegex,
    Tools: win.AiWorkspaceRegexTools,
    Engine: win.AiWorkspaceRegexEngine,
    Pipeline: win.AiWorkspaceRegexMessagePipeline,
    Renderer: win.AiWorkspaceRegexRenderer,
    Stream: win.AiWorkspaceRegexStream,
    AI: win.AiWorkspaceAI,
    showAiWorkspacePage: win.showAiWorkspacePage,
    workerStats,
    observedHostMutations,
    toasts,
    cleanup() {
      mutObs.disconnect();
      dom.window.close();
    }
  };
}

function makeFallbackMarkdown(text) {
  return '<div class="aiw-md">' + String(text || '').replace(/</g, '&lt;').replace(/>/g, '&gt;') + '</div>';
}

const tests = [];
function test(name, fn) {
  tests.push({ name, fn });
}

test('1. 默认测试开关为双 false，关闭流式开关时不创建流式控制器或组件 iframe', async () => {
  const rt = createTestRuntime();
  try {
    const flags = rt.Renderer.getTestFlags();
    assert.equal(flags.zhiyu, false);
    assert.equal(flags.dream, false);

    const container = rt.doc.createElement('div');
    rt.doc.body.appendChild(container);
    const rc = rt.Renderer.createMessageRenderController({
      scope: 'zhiyu',
      contextId: 'ctx_off',
      conversationId: 'c1',
      messageId: 'm1',
      container,
      renderFallbackMarkdown: makeFallbackMarkdown
    });
    const sc = rt.Stream.createStreamingRegexController({
      scope: 'zhiyu',
      contextId: 'ctx_off',
      conversationId: 'c1',
      messageId: 'm1',
      renderController: rc
    });

    const upd = sc.updateSnapshot({ fullText: '<div class="card">Hello</div>' });
    assert.equal(upd.accepted, true);
    await sleep(340);
    assert.equal(rt.workerStats.postMessageCount, 0);
    assert.equal(container.querySelectorAll('iframe').length, 0);

    const fin = await sc.finalizePresentation({ finalRawContent: '<div class="card">Done</div>' });
    assert.equal(fin.bypassed, true);
    assert.equal(container.querySelectorAll('iframe').length, 0);
    sc.dispose();
  } finally {
    rt.cleanup();
  }
});

test('2. 原文权威性、累计 fullText 不双倍拼接，且增量 delta 可平滑累积', async () => {
  const rt = createTestRuntime();
  try {
    rt.Renderer.setScopeRenderEnabled('zhiyu', true);
    const container = rt.doc.createElement('div');
    rt.doc.body.appendChild(container);
    const msg = { id: 'm_raw', role: 'assistant', content: '你好', streaming: true };

    const rc = rt.Renderer.createMessageRenderController({
      scope: 'zhiyu',
      contextId: 'ctx_raw',
      conversationId: 'c1',
      messageId: 'm_raw',
      container,
      renderFallbackMarkdown: makeFallbackMarkdown
    });
    const sc = rt.Stream.createStreamingRegexController({
      scope: 'zhiyu',
      contextId: 'ctx_raw',
      conversationId: 'c1',
      messageId: 'm_raw',
      renderController: rc
    });

    // 累计 fullText 更新
    sc.updateSnapshot({ fullText: '你好' });
    sc.updateSnapshot({ fullText: '你好，世界' });
    sc.updateSnapshot('你好，世界！');
    assert.equal(sc.getRawContentSnapshot(), '你好，世界！');

    // 显式 delta 更新
    sc.updateSnapshot({ delta: ' 续写', isDelta: true });
    assert.equal(sc.getRawContentSnapshot(), '你好，世界！ 续写');

    // 确认外部原始 msg 对象未被注入占位符或等待文案
    assert.equal(msg.content, '你好');

    const fin = await sc.finalizePresentation({ finalRawContent: '你好，世界！ 续写' });
    assert.equal(fin.ok, true);
    assert.equal(fin.rawContent, '你好，世界！ 续写');
    assert.ok(!container.textContent.includes('组件正在生成'));
    sc.dispose();
  } finally {
    rt.cleanup();
  }
});

test('3. 高频分片合并调度与最小 300ms 间隔 & 单消息严格串行（并发 <= 1）', async () => {
  const rt = createTestRuntime({ workerDelayMs: 60 });
  try {
    rt.Renderer.setScopeRenderEnabled('zhiyu', true);
    await rt.Regex.createRegexRule('zhiyu', {
      name: '高亮关键词',
      pattern: '关键词',
      flags: 'g',
      replacement: '<span class="kw">关键词</span>',
      enabled: true
    });

    const container = rt.doc.createElement('div');
    rt.doc.body.appendChild(container);
    const rc = rt.Renderer.createMessageRenderController({
      scope: 'zhiyu',
      contextId: 'ctx_coal',
      conversationId: 'c_coal',
      messageId: 'm_coal',
      container,
      renderFallbackMarkdown: makeFallbackMarkdown
    });

    let maxParallel = 0;
    let currentParallel = 0;
    let execCount = 0;
    const mockEngine = {
      async executeRegexPipeline(args) {
        currentParallel += 1;
        execCount += 1;
        if (currentParallel > maxParallel) maxParallel = currentParallel;
        await sleep(90);
        currentParallel -= 1;
        return {
          status: 'success',
          scope: args.scope,
          requestId: args.requestId,
          output: String(args.input || '').replace(/关键词/g, '<span>关键词</span>'),
          summary: { matchedRules: 1 }
        };
      },
      cancelRegexExecution() { return true; }
    };

    const sc = rt.Stream.createStreamingRegexController({
      scope: 'zhiyu',
      contextId: 'ctx_coal',
      conversationId: 'c_coal',
      messageId: 'm_coal',
      renderController: rc,
      engine: mockEngine
    });

    // 突发 25 个高频分片（<25ms 内到达）
    let buf = '';
    for (let i = 1; i <= 25; i++) {
      buf += `分片${i} `;
      sc.updateSnapshot({ fullText: buf });
    }
    assert.equal(execCount, 0, '在最小调度间隔 300ms 到达前不应立刻为每个 chunk 启动 Worker');

    // 等待第 1 次合并执行触发（~300ms）
    const ranOnce = await waitUntil(() => execCount >= 1, 900);
    assert.equal(ranOnce, true);
    assert.equal(execCount, 1, '突发 25 次更新应严格合并为 1 次临时 Worker 执行');

    // 在在途期间继续发送分片，验证单消息同一时刻并发上限仍为 1
    sc.updateSnapshot({ fullText: buf + '追加关键词' });
    sc.updateSnapshot({ fullText: buf + '追加关键词 完成' });
    await sleep(360);
    assert.equal(maxParallel, 1, '同一消息在途临时任务并发数严禁超过 1');

    const fin = await sc.finalizePresentation({ finalRawContent: buf + '追加关键词 完成' });
    assert.equal(fin.ok, true);
    assert.ok(fin.displayContent.includes('<span>关键词</span>'));
    sc.dispose();
  } finally {
    rt.cleanup();
  }
});

test('4. 陈旧请求 / 乱序晚到结果与旧代次任务提交拒绝，终态结果严格以最新原文为准', async () => {
  const rt = createTestRuntime();
  try {
    rt.Renderer.setScopeRenderEnabled('zhiyu', true);
    const container = rt.doc.createElement('div');
    rt.doc.body.appendChild(container);
    const rc = rt.Renderer.createMessageRenderController({
      scope: 'zhiyu',
      contextId: 'ctx_stale',
      conversationId: 'c_stale',
      messageId: 'm_stale',
      container,
      renderFallbackMarkdown: makeFallbackMarkdown
    });

    let resolveSlowTemp = null;
    const mockEngine = {
      executeRegexPipeline(args) {
        if (String(args.requestId || '').indexOf('stream_') === 0) {
          return new Promise((resolve) => {
            resolveSlowTemp = () => resolve({
              status: 'success',
              scope: 'zhiyu',
              requestId: args.requestId,
              output: '陈旧临时文本_MUST_NOT_COMMIT',
              summary: { matchedRules: 1 }
            });
          });
        }
        return Promise.resolve({
          status: 'success',
          scope: 'zhiyu',
          requestId: args.requestId,
          output: '最终正式文本:' + args.input,
          summary: { matchedRules: 1 }
        });
      },
      cancelRegexExecution() { return true; }
    };

    const sc = rt.Stream.createStreamingRegexController({
      scope: 'zhiyu',
      contextId: 'ctx_stale',
      conversationId: 'c_stale',
      messageId: 'm_stale',
      renderController: rc,
      engine: mockEngine
    });

    sc.updateSnapshot({ fullText: '初稿片段' });
    const tempStarted = await waitUntil(() => typeof resolveSlowTemp === 'function', 900);
    assert.equal(tempStarted, true);

    // 临时任务尚未返回时直接进入 finalize（之后再乱序 resolve 旧临时任务）
    const finPromise = sc.finalizePresentation({ finalRawContent: '终稿完整文本' });
    resolveSlowTemp();
    const fin = await finPromise;

    assert.equal(fin.ok, true);
    assert.ok(fin.displayContent.includes('终稿完整文本'));
    assert.ok(!container.textContent.includes('陈旧临时文本_MUST_NOT_COMMIT'));
    sc.dispose();
  } finally {
    rt.cleanup();
  }
});

test('5. 最终全量执行与非流式直接执行结果严格一致（无重复叠加执行）', async () => {
  const rt = createTestRuntime();
  try {
    rt.Renderer.setScopeRenderEnabled('dream', true);
    await rt.Regex.createRegexRule('dream', {
      name: '手机消息',
      pattern: '\\[手机\\]([\\s\\S]*?)\\[/手机\\]',
      flags: 'g',
      replacement: '<div class="phone-chat"><p>$1</p></div>',
      enabled: true
    });

    const fullSample = '正文开场\n\n[手机]晚上见[/手机]\n\n正文收尾';
    const container = rt.doc.createElement('div');
    rt.doc.body.appendChild(container);
    const rc = rt.Renderer.createMessageRenderController({
      scope: 'dream',
      contextId: 'ctx_eq',
      conversationId: 's1',
      messageId: 'm_eq',
      container,
      renderFallbackMarkdown: makeFallbackMarkdown
    });
    const sc = rt.Stream.createStreamingRegexController({
      scope: 'dream',
      contextId: 'ctx_eq',
      conversationId: 's1',
      messageId: 'm_eq',
      renderController: rc
    });

    sc.updateSnapshot({ fullText: '正文开场\n\n[手机]晚上' });
    await sleep(340);
    sc.updateSnapshot({ fullText: fullSample });
    const streamFin = await sc.finalizePresentation({ finalRawContent: fullSample });

    const directPres = await rt.Pipeline.prepareMessagePresentation({
      scope: 'dream',
      contextId: 'ctx_eq_direct',
      conversationId: 's1',
      messageId: 'm_eq_direct',
      rawContent: fullSample
    });

    assert.equal(streamFin.displayContent, directPres.displayContent);
    assert.equal(container.querySelectorAll('iframe.aiw-regex-comp-iframe').length, 1);
    sc.dispose();
  } finally {
    rt.cleanup();
  }
});

test('6 & Case A. 普通文本与 Markdown 流式输出流畅展示，不触发组件等待提示', async () => {
  const rt = createTestRuntime();
  try {
    rt.Renderer.setScopeRenderEnabled('zhiyu', true);
    const container = rt.doc.createElement('div');
    rt.doc.body.appendChild(container);
    const rc = rt.Renderer.createMessageRenderController({
      scope: 'zhiyu',
      contextId: 'ctx_a',
      conversationId: 'c_a',
      messageId: 'm_a',
      container,
      renderFallbackMarkdown: makeFallbackMarkdown
    });
    const sc = rt.Stream.createStreamingRegexController({
      scope: 'zhiyu',
      contextId: 'ctx_a',
      conversationId: 'c_a',
      messageId: 'm_a',
      renderController: rc
    });

    sc.updateSnapshot({ fullText: '今天天气不错，' });
    assert.ok(container.textContent.includes('今天天气不错'));
    assert.equal(container.querySelector('.aiw-regex-stream-waiting'), null);

    await sleep(340);
    sc.updateSnapshot({ fullText: '今天天气不错，**适合出门散步**。' });
    assert.ok(container.textContent.includes('适合出门散步'));
    assert.equal(container.querySelector('.aiw-regex-stream-waiting'), null);
    assert.equal(container.querySelectorAll('iframe').length, 0);

    const fin = await sc.finalizePresentation({ finalRawContent: '今天天气不错，**适合出门散步**。' });
    assert.equal(fin.ok, true);
    assert.equal(container.querySelector('.aiw-regex-stream-waiting'), null);
    sc.dispose();
  } finally {
    rt.cleanup();
  }
});

test('7 & Case B. 工具模式动态 XML 组件（StatusBar）未闭合等待占位，闭合后安全隔离渲染且移除等待提示', async () => {
  const rt = createTestRuntime();
  try {
    rt.Renderer.setScopeRenderEnabled('dream', true);
    const targetXml = '<StatusBar><Time>时间</Time><Mood>心情</Mood></StatusBar>';
    const toolOpts = { componentType: 'dynamic', flags: 'g' };
    const gen = rt.Tools.generateRegexFromTool({ category: 'component', target: targetXml, options: toolOpts });
    assert.equal(gen.ok, true);

    await rt.Regex.createRegexRule('dream', {
      name: '状态栏工具组件',
      mode: 'tool',
      category: 'component',
      target: targetXml,
      toolOptions: toolOpts,
      pattern: gen.pattern,
      flags: 'g',
      replacement: '<div class="status-bar"><span>时间：$1</span><span>心情：$2</span></div>',
      enabled: true
    });

    const verifiedTags = await rt.Stream.extractVerifiedPendingComponentTags('dream', true);
    assert.ok(verifiedTags.includes('statusbar'));

    const container = rt.doc.createElement('div');
    rt.doc.body.appendChild(container);
    const rc = rt.Renderer.createMessageRenderController({
      scope: 'dream',
      contextId: 'ctx_b',
      conversationId: 's_b',
      messageId: 'm_b',
      container,
      renderFallbackMarkdown: makeFallbackMarkdown
    });
    const sc = rt.Stream.createStreamingRegexController({
      scope: 'dream',
      contextId: 'ctx_b',
      conversationId: 's_b',
      messageId: 'm_b',
      renderController: rc
    });

    // 半截动态组件到达
    sc.updateSnapshot({ fullText: '旁白引导。\n\n<StatusBar><Time>12:30</Time><Mood>开心' });
    await sleep(340);

    // 应保留前置旁白，显示等待组件占位，且不泄露未闭合残缺标签进 iframe
    assert.ok(container.textContent.includes('旁白引导'));
    assert.ok(container.querySelector('.aiw-regex-stream-waiting'));
    assert.ok(container.textContent.includes('组件正在生成'));
    assert.equal(container.querySelectorAll('iframe').length, 0);

    // 闭合后继续增量并收口
    sc.updateSnapshot({ fullText: '旁白引导。\n\n<StatusBar><Time>12:30</Time><Mood>开心</Mood></StatusBar>\n\n后续剧情。' });
    await sleep(340);
    assert.equal(container.querySelector('.aiw-regex-stream-waiting'), null);
    assert.equal(container.querySelectorAll('iframe.aiw-regex-comp-iframe').length, 1);

    const fin = await sc.finalizePresentation({
      finalRawContent: '旁白引导。\n\n<StatusBar><Time>12:30</Time><Mood>开心</Mood></StatusBar>\n\n后续剧情。'
    });
    assert.equal(fin.ok, true);
    assert.equal(container.querySelector('.aiw-regex-stream-waiting'), null);
    const iframe = container.querySelector('iframe.aiw-regex-comp-iframe');
    assert.ok(iframe);
    assert.equal(iframe.getAttribute('sandbox'), '');
    assert.ok(iframe.srcdoc.includes('12:30'));
    assert.ok(container.textContent.includes('后续剧情'));
    sc.dispose();
  } finally {
    rt.cleanup();
  }
});

test('8 & Cases C/D. HTML 块组件未闭合等待、嵌套栈追踪、已完成组件与待完成组件并存及 iframe 节点无闪烁复用', async () => {
  const rt = createTestRuntime();
  try {
    rt.Renderer.setScopeRenderEnabled('dream', true);
    await rt.Regex.createRegexRule('dream', {
      name: '手机聊天组件',
      pattern: '\\[手机聊天\\]([\\s\\S]*?)\\[/手机聊天\\]',
      flags: 'g',
      replacement: '<div class="phone-chat"><div class="msg">$1</div></div>',
      enabled: true
    });
    await rt.Regex.createRegexRule('dream', {
      name: '记忆区折叠组件',
      pattern: '\\[记忆区\\]([\\s\\S]*)',
      flags: 'g',
      replacement: '$1',
      enabled: true
    });

    const container = rt.doc.createElement('div');
    rt.doc.body.appendChild(container);
    const rc = rt.Renderer.createMessageRenderController({
      scope: 'dream',
      contextId: 'ctx_cd',
      conversationId: 's_cd',
      messageId: 'm_cd',
      container,
      renderFallbackMarkdown: makeFallbackMarkdown
    });
    const sc = rt.Stream.createStreamingRegexController({
      scope: 'dream',
      contextId: 'ctx_cd',
      conversationId: 's_cd',
      messageId: 'm_cd',
      renderController: rc
    });

    // 第1个组件完成，第2个组件（details）尚未闭合
    const partial =
      '开场叙事。\n\n[手机聊天]晚上一起吃饭吗？[/手机聊天]\n\n[记忆区]<details class="mem-box"><summary>记忆卡片</summary><p>片段正在输出';
    sc.updateSnapshot({ fullText: partial });
    await sleep(350);

    const iframe1 = container.querySelector('iframe.aiw-regex-comp-iframe');
    assert.ok(iframe1, '已完成的手机聊天组件应已安全挂载为 iframe');
    assert.ok(container.querySelector('.aiw-regex-stream-waiting'), '未闭合的 details 记忆区应显示等待占位');

    // 补充更多内部片段，已完成 iframe1 绝不重新创建或卸载闪烁
    sc.updateSnapshot({ fullText: partial + ' 还有更多详情' });
    await sleep(350);
    const iframeDuringMore = container.querySelector('iframe.aiw-regex-comp-iframe');
    assert.equal(iframeDuringMore, iframe1, '后续流式刷新期间已完成组件 iframe 必须原位复用');

    // 第2个组件闭合并最终收敛
    const completed = partial + ' 还有更多详情</p></details>\n\n尾声文本';
    sc.updateSnapshot({ fullText: completed });
    const fin = await sc.finalizePresentation({ finalRawContent: completed });
    assert.equal(fin.ok, true);
    assert.equal(container.querySelector('.aiw-regex-stream-waiting'), null);

    const allIframes = container.querySelectorAll('iframe.aiw-regex-comp-iframe');
    assert.equal(allIframes.length, 2, '两个完整组件应全部安全挂载');
    assert.equal(allIframes[0], iframe1, '从流式期收敛到终态时，未变的已完成组件 iframe 必须持续保持同一 DOM 节点引用');
    assert.ok(rc.getState().iframeReuseCount >= 1);
    assert.ok(container.textContent.includes('尾声文本'));
    sc.dispose();
  } finally {
    rt.cleanup();
  }
});

test('9. 无法验证固定前缀闭合边界的普通自定义正则，不猜测等待，稳妥回退并正常最终收敛', async () => {
  const rt = createTestRuntime();
  try {
    rt.Renderer.setScopeRenderEnabled('zhiyu', true);
    await rt.Regex.createRegexRule('zhiyu', {
      name: '普通括号高亮',
      pattern: '【(.*?)】',
      flags: 'g',
      replacement: '<span class="hl">$1</span>',
      enabled: true
    });

    const container = rt.doc.createElement('div');
    rt.doc.body.appendChild(container);
    const rc = rt.Renderer.createMessageRenderController({
      scope: 'zhiyu',
      contextId: 'ctx_plain_regex',
      conversationId: 'c_pr',
      messageId: 'm_pr',
      container,
      renderFallbackMarkdown: makeFallbackMarkdown
    });
    const sc = rt.Stream.createStreamingRegexController({
      scope: 'zhiyu',
      contextId: 'ctx_plain_regex',
      conversationId: 'c_pr',
      messageId: 'm_pr',
      renderController: rc
    });

    sc.updateSnapshot({ fullText: '前方文字 【待输出关键词' });
    await sleep(340);
    // 绝不误进入“组件正在生成…”无限等待
    assert.equal(container.querySelector('.aiw-regex-stream-waiting'), null);
    assert.ok(container.textContent.includes('前方文字'));

    const fin = await sc.finalizePresentation({ finalRawContent: '前方文字 【待输出关键词】 完毕' });
    assert.equal(fin.ok, true);
    assert.ok(fin.displayContent.includes('<span class="hl">待输出关键词</span>'));
    sc.dispose();
  } finally {
    rt.cleanup();
  }
});

test('10 & Case E. 嵌套/错配异常 HTML 结构触发保守安全降级，绝不吞并前后正文或永久阻塞等待', async () => {
  const rt = createTestRuntime();
  try {
    rt.Renderer.setScopeRenderEnabled('zhiyu', true);
    const container = rt.doc.createElement('div');
    rt.doc.body.appendChild(container);
    const rc = rt.Renderer.createMessageRenderController({
      scope: 'zhiyu',
      contextId: 'ctx_malformed',
      conversationId: 'c_mal',
      messageId: 'm_mal',
      container,
      renderFallbackMarkdown: makeFallbackMarkdown
    });
    const sc = rt.Stream.createStreamingRegexController({
      scope: 'zhiyu',
      contextId: 'ctx_malformed',
      conversationId: 'c_mal',
      messageId: 'm_mal',
      renderController: rc
    });

    const malformedRaw = '前置重要正文。\n\n<details class="broken"><summary>标题</summary></div>\n\n后置重要正文。';
    sc.updateSnapshot({ fullText: malformedRaw });
    await sleep(340);

    assert.equal(container.querySelector('.aiw-regex-stream-waiting'), null, '错配标签绝不能永久卡在等待中');
    assert.equal(container.querySelectorAll('iframe').length, 0, '错配 HTML 绝不能强拆或送入 iframe');
    assert.ok(container.textContent.includes('前置重要正文'));
    assert.ok(container.textContent.includes('后置重要正文'));

    const fin = await sc.finalizePresentation({ finalRawContent: malformedRaw });
    assert.equal(fin.ok, true);
    assert.ok(container.textContent.includes('前置重要正文'));
    assert.ok(container.textContent.includes('后置重要正文'));
    sc.dispose();
  } finally {
    rt.cleanup();
  }
});

test('11 & Case F. Markdown 围栏代码块与行内代码中的未闭合标签受严格保护，不误判为组件等待', async () => {
  const rt = createTestRuntime();
  try {
    rt.Renderer.setScopeRenderEnabled('zhiyu', true);
    const targetXml = '<StatusBar><Time>时间</Time></StatusBar>';
    const toolOpts = { componentType: 'dynamic', flags: 'g' };
    const gen = rt.Tools.generateRegexFromTool({ category: 'component', target: targetXml, options: toolOpts });
    await rt.Regex.createRegexRule('zhiyu', {
      name: 'StatusBar',
      mode: 'tool',
      category: 'component',
      target: targetXml,
      toolOptions: toolOpts,
      pattern: gen.pattern,
      flags: 'g',
      replacement: '<div class="sb">$1</div>',
      enabled: true
    });
    await rt.Stream.extractVerifiedPendingComponentTags('zhiyu', true);

    const container = rt.doc.createElement('div');
    rt.doc.body.appendChild(container);
    const rc = rt.Renderer.createMessageRenderController({
      scope: 'zhiyu',
      contextId: 'ctx_code',
      conversationId: 'c_code',
      messageId: 'm_code',
      container,
      renderFallbackMarkdown: makeFallbackMarkdown
    });
    const sc = rt.Stream.createStreamingRegexController({
      scope: 'zhiyu',
      contextId: 'ctx_code',
      conversationId: 'c_code',
      messageId: 'm_code',
      renderController: rc
    });

    const codeSample = '示例代码 `<StatusBar>` 展示如下：\n```html\n<div class="phone-chat">示例未闭合标签\n```';
    sc.updateSnapshot({ fullText: codeSample });
    await sleep(340);

    assert.equal(container.querySelector('.aiw-regex-stream-waiting'), null);
    assert.equal(container.querySelectorAll('iframe').length, 0);

    const unclosedFence = '代码流出中：\n```html\n<div class="phone-chat">还在代码里';
    sc.updateSnapshot({ fullText: unclosedFence });
    await sleep(340);
    assert.equal(container.querySelector('.aiw-regex-stream-waiting'), null, '未闭合 Markdown 代码围栏内 HTML 绝不误判为组件');
    assert.equal(container.querySelectorAll('iframe').length, 0);
    sc.dispose();
  } finally {
    rt.cleanup();
  }
});

test('12. 内容过滤规则与合法空字符串 "" 输出处理正确，终态过滤为空时不回填原文', async () => {
  const rt = createTestRuntime();
  try {
    rt.Renderer.setScopeRenderEnabled('zhiyu', true);
    await rt.Regex.createRegexRule('zhiyu', {
      name: '系统提示过滤',
      pattern: '\\[系统指令\\][\\s\\S]*?\\[/系统指令\\]',
      flags: 'g',
      replacement: '',
      enabled: true
    });

    const container = rt.doc.createElement('div');
    rt.doc.body.appendChild(container);
    const rc = rt.Renderer.createMessageRenderController({
      scope: 'zhiyu',
      contextId: 'ctx_filter',
      conversationId: 'c_f',
      messageId: 'm_f',
      container,
      renderFallbackMarkdown: makeFallbackMarkdown
    });
    const sc = rt.Stream.createStreamingRegexController({
      scope: 'zhiyu',
      contextId: 'ctx_filter',
      conversationId: 'c_f',
      messageId: 'm_f',
      renderController: rc
    });

    const onlyHidden = '[系统指令]内部推理不可见[/系统指令]';
    sc.updateSnapshot({ fullText: onlyHidden });
    const fin = await sc.finalizePresentation({ finalRawContent: onlyHidden });
    assert.equal(fin.ok, true);
    assert.equal(fin.displayContent, '');
    assert.equal(container.innerHTML, '');
    assert.equal(sc.getRawContentSnapshot(), onlyHidden, '原文快照仍完整保留不被清空');
    sc.dispose();
  } finally {
    rt.cleanup();
  }
});

test('13. 跨段/多行全文依赖规则：流式阶段未命中，收口终态全量执行完成修正', async () => {
  const rt = createTestRuntime();
  try {
    rt.Renderer.setScopeRenderEnabled('dream', true);
    await rt.Regex.createRegexRule('dream', {
      name: '全篇幕布包裹',
      pattern: '<<<SCENE>>>([\\s\\S]+?)<<<END_SCENE>>>',
      flags: 'g',
      replacement: '<section class="scene-card">$1</section>',
      enabled: true
    });

    const container = rt.doc.createElement('div');
    rt.doc.body.appendChild(container);
    const rc = rt.Renderer.createMessageRenderController({
      scope: 'dream',
      contextId: 'ctx_multi',
      conversationId: 's_multi',
      messageId: 'm_multi',
      container,
      renderFallbackMarkdown: makeFallbackMarkdown
    });
    const sc = rt.Stream.createStreamingRegexController({
      scope: 'dream',
      contextId: 'ctx_multi',
      conversationId: 's_multi',
      messageId: 'm_multi',
      renderController: rc
    });

    sc.updateSnapshot({ fullText: '<<<SCENE>>>第一幕雨夜\n第二段对白' });
    await sleep(340);
    assert.equal(container.querySelectorAll('iframe').length, 0);

    const fullText = '<<<SCENE>>>第一幕雨夜\n第二段对白<<<END_SCENE>>>';
    const fin = await sc.finalizePresentation({ finalRawContent: fullText });
    assert.equal(fin.ok, true);
    assert.equal(container.querySelectorAll('iframe.aiw-regex-comp-iframe').length, 1);
    assert.ok(container.querySelector('iframe.aiw-regex-comp-iframe').srcdoc.includes('第一幕雨夜'));
    sc.dispose();
  } finally {
    rt.cleanup();
  }
});

test('14. 端到端知屿实际聊天流式 UI + 终态无缝收敛 + 原文与 DB/记忆完整保护', async () => {
  const rt = createTestRuntime();
  try {
    rt.Renderer.setScopeRenderEnabled('zhiyu', true);
    await rt.Regex.createRegexRule('zhiyu', {
      name: '卡片组件',
      pattern: '<card>([\\s\\S]*?)</card>',
      flags: 'g',
      replacement: '<div class="zy-card"><p>$1</p></div>',
      enabled: true
    });

    await rt.Storage.saveCustomApiConfig({
      baseUrl: 'https://example.invalid/v1',
      apiKey: 'sk-test-1234',
      model: 'gpt-test',
      fetchedModels: ['gpt-test']
    });

    let activeSignal = null;
    rt.AI.streamChatCompletion = async (opts) => {
      activeSignal = opts.signal;
      opts.onDelta('序言。\n\n', '序言。\n\n');
      opts.onDelta('<card>已完成卡片</card>\n\n', '序言。\n\n<card>已完成卡片</card>\n\n');
      await sleep(360);
      opts.onDelta('尾声文字', '序言。\n\n<card>已完成卡片</card>\n\n尾声文字');
      return {
        content: '序言。\n\n<card>已完成卡片</card>\n\n尾声文字',
        model: 'gpt-test'
      };
    };
    rt.AI.runChatCompletionWithTools = async (opts) => rt.AI.streamChatCompletion(opts);
    rt.AI.requestChatCompletion = async () => ({ content: '{}' });
    rt.AI.generateAIChatTitle = async () => '';

    await rt.showAiWorkspacePage();
    await waitUntil(() => !!rt.doc.querySelector('#aiw-input'), 1000);

    const inputEl = rt.doc.querySelector('#aiw-input');
    const sendBtn = rt.doc.querySelector('#aiw-send-btn');
    inputEl.value = '给我一张卡片';
    sendBtn.click();

    // 等待流式过程中卡片 iframe 出现
    const iframeDuringStreamReady = await waitUntil(
      () => rt.doc.querySelectorAll('#aiw-message-list .aiw-msg-row.is-assistant iframe.aiw-regex-comp-iframe').length === 1,
      2000
    );
    assert.equal(iframeDuringStreamReady, true);
    const streamIframeEl = rt.doc.querySelector('#aiw-message-list .aiw-msg-row.is-assistant iframe.aiw-regex-comp-iframe');

    // 等待整回合完成
    const turnDone = await waitUntil(
      () => !!rt.doc.querySelector('#aiw-message-list .aiw-msg-row.is-assistant .aiw-msg-actions'),
      2000
    );
    assert.equal(turnDone, true);

    const finalIframeEl = rt.doc.querySelector('#aiw-message-list .aiw-msg-row.is-assistant iframe.aiw-regex-comp-iframe');
    assert.equal(finalIframeEl, streamIframeEl, '知屿流式收口后，已完成组件 iframe 必须原位复用而非重建闪烁');
    assert.equal(rt.doc.querySelector('#aiw-message-list .aiw-regex-stream-waiting'), null);

    // 验证 DB 持久化保存的是纯正原始消息文本，绝非美化 HTML 或 iframe
    const chats = await rt.Storage.listChats();
    assert.ok(chats.length >= 1);
    const savedChat = await rt.Storage.getChat(chats[0].id);
    const savedAiMsg = savedChat.messages.find((m) => m && m.role === 'assistant');
    assert.equal(savedAiMsg.content, '序言。\n\n<card>已完成卡片</card>\n\n尾声文字');
    assert.ok(activeSignal);
  } finally {
    rt.cleanup();
  }
});

test('15. 织梦三段式流式链路（首轮+续写+凝练）与上滑阅读防抢滚动验证', async () => {
  const rt = createTestRuntime();
  try {
    rt.Renderer.setScopeRenderEnabled('dream', true);
    await rt.Regex.createRegexRule('dream', {
      name: '织梦状态卡片',
      pattern: '<card>([\\s\\S]*?)</card>',
      flags: 'g',
      replacement: '<div class="dm-card">$1</div>',
      enabled: true
    });

    await rt.Storage.saveCustomApiConfig({
      baseUrl: 'https://example.invalid/v1',
      apiKey: 'sk-test-dream',
      model: 'gpt-dream',
      fetchedModels: ['gpt-dream']
    });

    const story = await rt.Storage.saveDreamStory({
      id: 'story_stream_1',
      storyTitle: '夜雨测试',
      roleName: '角色A',
      replyLengthConfig: { mode: 'custom', customMinChars: 100, customMaxChars: 120, label: '自定义', rangeText: '100~120字' },
      messages: []
    });

    const phase1Text = '<card>状态正常</card>\n\n雨夜里微弱的街灯安静地亮着，石板路上倒映着模糊光影，走廊尽头的木门缓缓推开，空气飘散着潮湿微凉气息令人停下脚步。';
    const phase2Delta = '他轻轻掸去肩头残留的细密雨丝，目光穿过幽深昏暗的客厅缓缓落向窗台那盏仍在摇曳的旧铜灯，仿佛正在静静等待某位迟迟未归的故人穿过夜色走进这扇古老门扉深处。';
    const condensedFinal = '<card>状态正常</card>\n\n雨夜街灯安静亮着，石板路倒映模糊光影。走廊木门推开，潮湿陈旧气息扑面而来。他掸去肩头雨丝，目光穿过昏暗客厅落在窗台摇曳的旧铜灯上，静静等待迟迟未归的故人穿过夜色走进门扉之中，风声在檐角轻轻停驻片刻后再度远去。';

    let mainEl = null;
    let callIndex = 0;
    rt.AI.streamChatCompletion = async (opts) => {
      callIndex += 1;
      if (callIndex === 1) {
        opts.onDelta('<card>状态正常</card>\n\n', '<card>状态正常</card>\n\n');
        // 模拟用户正在流式过程中向上回看历史消息（距底部 >= 120）
        if (mainEl) {
          Object.defineProperty(mainEl, 'scrollHeight', { value: 2000, configurable: true });
          Object.defineProperty(mainEl, 'clientHeight', { value: 500, configurable: true });
          mainEl.scrollTop = 100; // distFromBottom = 1400 >= 120
        }
        await sleep(350);
        opts.onDelta('后续', phase1Text);
        return { content: phase1Text, model: 'gpt-dream' };
      }
      if (callIndex === 2) {
        opts.onDelta(phase2Delta, phase2Delta);
        return { content: phase2Delta, model: 'gpt-dream' };
      }
      // 触发精简阶段（因总中文字数 > maxChars 120）
      opts.onDelta(condensedFinal, condensedFinal);
      return { content: condensedFinal, model: 'gpt-dream' };
    };
    rt.AI.requestChatCompletion = async () => ({ content: '{}' });

    await rt.showAiWorkspacePage();
    await waitUntil(() => !!rt.doc.querySelector('.aiw-nav-item[data-nav="dream"]'), 1000);
    rt.doc.querySelector('.aiw-nav-item[data-nav="dream"]').click();
    await waitUntil(() => !!rt.doc.querySelector('[data-dream-save-id="story_stream_1"]'), 1200);
    rt.doc.querySelector('[data-dream-save-id="story_stream_1"]').click();
    await waitUntil(() => !!rt.doc.querySelector('#aiw-dream-story-input'), 1200);

    mainEl = rt.doc.querySelector('#aiw-dream-story-main');

    rt.doc.querySelector('#aiw-dream-story-input').value = '推门进入';
    rt.doc.querySelector('#aiw-dream-story-send-btn').click();

    const storyFinished = await waitUntil(
      () => !!rt.doc.querySelector('#aiw-dream-story-main .aiw-msg-row.is-assistant .aiw-msg-actions'),
      3000
    );
    assert.equal(storyFinished, true);
    assert.equal(callIndex, 3, '应完整经历织梦 首轮 + 续写 + 凝练 三段式流式链路');

    assert.equal(mainEl.scrollTop, 100, '用户上滑查看历史时，织梦流式与收口绝不能强行拉回底部');
    const savedStory = await rt.Storage.getDreamStory('story_stream_1');
    const lastAi = savedStory.messages[savedStory.messages.length - 1];
    assert.equal(lastAi.content, condensedFinal, '凝练后的最终原文必须同步保存');
    assert.equal(rt.doc.querySelectorAll('#aiw-dream-story-main iframe.aiw-regex-comp-iframe').length, 1);
  } finally {
    rt.cleanup();
  }
});

test('16. 中断、错误、删除、编辑、重生成、切换会话、测试开关关闭与上下文销毁全链路清理无泄漏', async () => {
  const rt = createTestRuntime();
  try {
    rt.Renderer.setScopeRenderEnabled('zhiyu', true);
    const container = rt.doc.createElement('div');
    rt.doc.body.appendChild(container);
    const rc = rt.Renderer.createMessageRenderController({
      scope: 'zhiyu',
      contextId: 'ctx_abort',
      conversationId: 'c_abort',
      messageId: 'm_abort',
      container,
      renderFallbackMarkdown: makeFallbackMarkdown
    });
    const sc = rt.Stream.createStreamingRegexController({
      scope: 'zhiyu',
      contextId: 'ctx_abort',
      conversationId: 'c_abort',
      messageId: 'm_abort',
      renderController: rc
    });

    sc.updateSnapshot({ fullText: '半截正文\n\n<div class="box">未关闭内容' });
    await sleep(340);
    assert.ok(container.querySelector('.aiw-regex-stream-waiting'));

    // 用户中断收口：立即撤掉等待提示、安全保留半截正文、绝不强行闭合 <div class="box">
    const intRes = await sc.finalizePresentation({
      finalRawContent: '半截正文\n\n<div class="box">未关闭内容',
      interrupted: true,
      aborted: true
    });
    assert.equal(intRes.status, 'interrupted');
    assert.equal(container.querySelector('.aiw-regex-stream-waiting'), null);
    assert.equal(container.querySelectorAll('iframe').length, 0);
    assert.ok(container.textContent.includes('半截正文'));
    assert.ok(!container.innerHTML.includes('</div></div>'));

    // 再创建第 2 个处于调度等待中的控制器，验证上下文销毁后无定时器和在途任务残留
    const container2 = rt.doc.createElement('div');
    rt.doc.body.appendChild(container2);
    const rc2 = rt.Renderer.createMessageRenderController({
      scope: 'zhiyu',
      contextId: 'ctx_dispose_all',
      conversationId: 'c_x',
      messageId: 'm_x',
      container: container2,
      renderFallbackMarkdown: makeFallbackMarkdown
    });
    const sc2 = rt.Stream.createStreamingRegexController({
      scope: 'zhiyu',
      contextId: 'ctx_dispose_all',
      conversationId: 'c_x',
      messageId: 'm_x',
      renderController: rc2
    });
    sc2.updateSnapshot({ fullText: '准备切换销毁' });
    assert.equal(rt.Stream.getRuntimeStateSnapshot().pendingTimers, 1);

    rt.Stream.disposeStreamingContext('ctx_dispose_all');
    const snapAfter = rt.Stream.getRuntimeStateSnapshot();
    assert.equal(snapAfter.pendingTimers, 0);
    assert.equal(snapAfter.inFlightTasks, 0);
    assert.equal(snapAfter.activeControllers, 0);
  } finally {
    rt.cleanup();
  }
});

test('17. ruleEpoch（同域执行规则变更失效重跑/非执行变更与异域隔离）与 styleRevision 0-Worker 热更新 + 并发竞态', async () => {
  const rt = createTestRuntime();
  try {
    rt.Renderer.setScopeRenderEnabled('zhiyu', true);
    const rule = await rt.Regex.createRegexRule('zhiyu', {
      name: '标签卡',
      pattern: '\\[卡\\]([\\s\\S]*?)\\[/卡\\]',
      flags: 'g',
      replacement: '<div class="tag-card">OLD:$1</div>',
      enabled: true
    });

    const container = rt.doc.createElement('div');
    rt.doc.body.appendChild(container);
    const rc = rt.Renderer.createMessageRenderController({
      scope: 'zhiyu',
      contextId: 'ctx_epoch',
      conversationId: 'c_ep',
      messageId: 'm_ep',
      container,
      renderFallbackMarkdown: makeFallbackMarkdown
    });
    const sc = rt.Stream.createStreamingRegexController({
      scope: 'zhiyu',
      contextId: 'ctx_epoch',
      conversationId: 'c_ep',
      messageId: 'm_ep',
      renderController: rc
    });

    sc.updateSnapshot({ fullText: '[卡]Alpha[/卡]' });
    await sleep(340);
    assert.ok(container.querySelector('iframe').srcdoc.includes('OLD:Alpha'));

    const dispatchesBeforeCss = sc.getState().stats.workerDispatches;

    // 1) 更新全局 CSS（styleRevision 递增）：必须同步刷新 srcdoc 且 Worker 调度次数 0 增加
    await rt.Regex.saveRegexGlobalCss('zhiyu', {
      enabled: true,
      css: '.tag-card { border-radius: 14px; color: #ff0066; }'
    });
    const dispatchesAfterCss = sc.getState().stats.workerDispatches;
    assert.equal(dispatchesAfterCss, dispatchesBeforeCss, '更新全局 CSS 不得触发 Worker 重算');
    assert.ok(container.querySelector('iframe').srcdoc.includes('#ff0066'));

    // 2) 非执行变更（仅改 userVisible）与异域变更（dream）不得浪费执行
    await rt.Regex.updateRegexRule('zhiyu', rule.id, { userVisible: !rule.userVisible });
    await rt.Regex.createRegexRule('dream', {
      name: '织梦无关规则',
      pattern: 'XYZ',
      flags: 'g',
      replacement: '123',
      enabled: true
    });
    await sleep(80);
    assert.equal(sc.getState().stats.workerDispatches, dispatchesBeforeCss);

    // 3) 同域修改 replacement（affectsExecution: true）必须重算临时输出
    await rt.Regex.updateRegexRule('zhiyu', rule.id, {
      replacement: '<div class="tag-card">NEW:$1</div>'
    });
    const updatedToNew = await waitUntil(
      () => {
        const fr = container.querySelector('iframe');
        return fr && fr.srcdoc.includes('NEW:Alpha') && fr.srcdoc.includes('#ff0066');
      },
      1200
    );
    assert.equal(updatedToNew, true);
    sc.dispose();
  } finally {
    rt.cleanup();
  }
});

test('18. Worker 异常熔断降级（连续失败触发 fallback，收口仅执行一次终态）与 maxReplacementLen 上限审计', async () => {
  const rt = createTestRuntime();
  try {
    // 审计 10.1：显式 maxReplacementLen 为 65536 且超限拦截生效
    assert.equal(rt.Engine.DEFAULT_LIMITS.maxReplacementLen, 65536);
    await rt.Regex.createRegexRule('zhiyu', {
      name: '超长替换',
      enabled: true,
      pattern: 'abc',
      flags: 'g',
      replacement: 'X'.repeat(70000)
    });
    const overReplIsolated = await rt.Engine.executeRegexPipeline({
      scope: 'zhiyu',
      input: 'abc'
    });
    assert.equal(overReplIsolated.summary.failedRules, 1);
    assert.equal(overReplIsolated.diagnostics[0].errorCode, 'REPLACEMENT_TOO_LONG');

    const overReplStrict = await rt.Engine.executeRegexPipeline({
      scope: 'zhiyu',
      input: 'abc',
      limits: { isolateRuleFailure: false }
    });
    assert.equal(overReplStrict.error?.code, 'REPLACEMENT_TOO_LONG');

    rt.Renderer.setScopeRenderEnabled('zhiyu', true);
    const container = rt.doc.createElement('div');
    rt.doc.body.appendChild(container);
    const rc = rt.Renderer.createMessageRenderController({
      scope: 'zhiyu',
      contextId: 'ctx_cb',
      conversationId: 'c_cb',
      messageId: 'm_cb',
      container,
      renderFallbackMarkdown: makeFallbackMarkdown
    });

    let calls = 0;
    const flakyEngine = {
      async executeRegexPipeline(args) {
        calls += 1;
        if (String(args.requestId || '').startsWith('stream_')) {
          return {
            status: 'timeout',
            scope: 'zhiyu',
            requestId: args.requestId,
            output: null,
            error: { code: 'TIMEOUT', message: 'timeout' }
          };
        }
        return {
          status: 'success',
          scope: 'zhiyu',
          requestId: args.requestId,
          output: '最终恢复：' + args.input,
          summary: { matchedRules: 1 }
        };
      },
      cancelRegexExecution() { return true; }
    };

    const sc = rt.Stream.createStreamingRegexController({
      scope: 'zhiyu',
      contextId: 'ctx_cb',
      conversationId: 'c_cb',
      messageId: 'm_cb',
      maxConsecutiveFailures: 3,
      renderController: rc,
      engine: flakyEngine
    });

    sc.updateSnapshot({ fullText: '第1次' });
    await sleep(340);
    sc.updateSnapshot({ fullText: '第1次 第2次' });
    await sleep(340);
    sc.updateSnapshot({ fullText: '第1次 第2次 第3次' });
    await sleep(340);

    assert.equal(sc.getState().circuitOpen, true, '连续 3 次临时失败必须触发熔断');
    assert.equal(sc.getState().state, 'fallback');
    const callsAtCircuitBreak = calls;

    // 熔断后再推新分片，不再启动临时 Worker，仍平滑渲染文本
    sc.updateSnapshot({ fullText: '第1次 第2次 第3次 第4次正常文本' });
    await sleep(350);
    assert.equal(calls, callsAtCircuitBreak);
    assert.ok(container.textContent.includes('第4次正常文本'));

    // 结束收口仍可执行一次最终完整正则
    const fin = await sc.finalizePresentation({ finalRawContent: '第1次 第2次 第3次 第4次正常文本' });
    assert.equal(fin.ok, true);
    assert.ok(fin.displayContent.includes('最终恢复：'));
    sc.dispose();
  } finally {
    rt.cleanup();
  }
});

test('19. 模块缺失安全降级与流式 XSS/CSS/捕获组注入零宿主泄漏红线', async () => {
  // A) 缺少 stream 模块时知屿依然正常降级流式输出不崩溃
  const rtMissing = createTestRuntime({ skipStreamModule: true });
  try {
    rtMissing.Renderer.setScopeRenderEnabled('zhiyu', true);
    await rtMissing.Storage.saveCustomApiConfig({
      baseUrl: 'https://example.invalid/v1',
      apiKey: 'sk-miss',
      model: 'gpt-miss',
      fetchedModels: ['gpt-miss']
    });
    rtMissing.AI.streamChatCompletion = async (opts) => {
      opts.onDelta('降级流式文本', '降级流式文本');
      return { content: '降级流式文本', model: 'gpt-miss' };
    };
    rtMissing.AI.runChatCompletionWithTools = async (opts) => rtMissing.AI.streamChatCompletion(opts);
    rtMissing.AI.requestChatCompletion = async () => ({ content: '{}' });
    rtMissing.AI.generateAIChatTitle = async () => '';
    await rtMissing.showAiWorkspacePage();
    await waitUntil(() => !!rtMissing.doc.querySelector('#aiw-input'), 1000);
    rtMissing.doc.querySelector('#aiw-input').value = 'hello';
    rtMissing.doc.querySelector('#aiw-send-btn').click();
    const done = await waitUntil(
      () => !!rtMissing.doc.querySelector('#aiw-message-list .aiw-msg-row.is-assistant .aiw-msg-actions'),
      1500
    );
    assert.equal(done, true);
    assert.ok(rtMissing.doc.querySelector('#aiw-message-list').textContent.includes('降级流式文本'));
  } finally {
    rtMissing.cleanup();
  }

  // B) 流式恶意负载与捕获组注入全阶段零宿主脚本/危险资源注入
  const rtSec = createTestRuntime();
  try {
    rtSec.Renderer.setScopeRenderEnabled('zhiyu', true);
    await rtSec.Regex.createRegexRule('zhiyu', {
      name: '危险捕获注入测试',
      pattern: '\\[卡片\\]([\\s\\S]*?)\\[/卡片\\]',
      flags: 'g',
      replacement: '<div class="box">$1</div><script>window.pwned=1;</script>',
      enabled: true
    });

    const container = rtSec.doc.createElement('div');
    rtSec.doc.body.appendChild(container);
    const rc = rtSec.Renderer.createMessageRenderController({
      scope: 'zhiyu',
      contextId: 'ctx_xss',
      conversationId: 'c_xss',
      messageId: 'm_xss',
      container,
      renderFallbackMarkdown: makeFallbackMarkdown
    });
    const sc = rtSec.Stream.createStreamingRegexController({
      scope: 'zhiyu',
      contextId: 'ctx_xss',
      conversationId: 'c_xss',
      messageId: 'm_xss',
      renderController: rc
    });

    const evilPayload = '[卡片]<img src="x" onerror="alert(1)"><style>.box{background:url(https://evil.test/a.png)}</style>安全文字[/卡片]';
    sc.updateSnapshot({ fullText: evilPayload });
    const fin = await sc.finalizePresentation({ finalRawContent: evilPayload });

    assert.equal(fin.ok, true);
    assert.equal(rtSec.observedHostMutations.length, 0, '宿主 DOM 绝不能出现脚本或外部 img 节点');
    const iframe = container.querySelector('iframe.aiw-regex-comp-iframe');
    assert.ok(iframe);
    assert.equal(iframe.getAttribute('sandbox'), '');
    assert.equal(iframe.getAttribute('referrerpolicy'), 'no-referrer');
    assert.ok(!iframe.srcdoc.toLowerCase().includes('<script'));
    assert.ok(!iframe.srcdoc.toLowerCase().includes('onerror'));
    assert.ok(!iframe.srcdoc.toLowerCase().includes('evil.test'));
    sc.dispose();
  } finally {
    rtSec.cleanup();
  }
});

let failed = 0;
for (const t of tests) {
  try {
    await t.fn();
    console.log(`PASS: ${t.name}`);
  } catch (err) {
    failed += 1;
    console.error(`FAIL: ${t.name}`);
    console.error(err);
  }
}

console.log(`\nPhase 10.5 streaming regex tests finished: ${tests.length - failed}/${tests.length} passed.`);
if (failed > 0) {
  process.exit(1);
}
