// tests/ai-workspace-regex-phase10-4.test.mjs
// 知屿 / 织梦正则系统 第十阶段（10.4）全局 CSS 与模块化组件组合自动化测试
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
    Storage: win.AiWorkspaceStorage,
    Regex: win.AiWorkspaceRegex,
    Preview: win.AiWorkspaceRegexPreview,
    Transfer: win.AiWorkspaceRegexTransfer,
    Engine: win.AiWorkspaceRegexEngine,
    Pipeline: win.AiWorkspaceRegexMessagePipeline,
    Renderer: win.AiWorkspaceRegexRenderer,
    Settings: win.AiWorkspaceSettings,
    Workspace: win.AiWorkspace,
    showAiWorkspacePage: win.showAiWorkspacePage,
    mountRegexManagementPage: win.mountRegexManagementPage,
    openSharedRegexEditor: win.openSharedRegexEditor,
    openGlobalCssEditorModal: win.openGlobalCssEditorModal,
    openCombinedRegexTestModal: win.openCombinedRegexTestModal,
    toasts,
    getClipboard: () => clipboardText,
    setClipboard: (v) => { clipboardText = String(v || ''); },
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
  return '<div class="aiw-md"><p class="aiw-md-p">' + escaped.replace(/\n/g, '<br>') + '</p></div>';
}

function assertStrictIframeSandbox(iframeEl) {
  assert.ok(iframeEl, '应存在渲染的 iframe 元素');
  assert.equal(iframeEl.getAttribute('sandbox'), '', 'sandbox 属性必须严格为空字符串');
  assert.equal(iframeEl.getAttribute('src'), null, '不得设置外链 src');
  const srcdoc = iframeEl.getAttribute('srcdoc') || '';
  assert.ok(srcdoc.length > 0, 'srcdoc 必须非空');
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
// 1. 全局 CSS 存储隔离、修订号独立递增、9.1~9.3 规则 JSON 导出/导入互不干扰
// ============================================================
await runTest('1. 知屿与织梦全局 CSS 作用域隔离、修订号与规则 Epoch 分离及 9.1~9.3 导出导入独立性', async () => {
  const rt = createTestRuntime();
  try {
    // 默认状态
    const defZy = await rt.Storage.getRegexGlobalCss('zhiyu');
    const defDm = await rt.Storage.getRegexGlobalCss('dream');
    assert.equal(defZy.enabled, false);
    assert.equal(defZy.css, '');
    assert.equal(defDm.enabled, false);
    assert.equal(defDm.css, '');

    const zyEpoch0 = rt.Storage.getRegexRuleEpoch('zhiyu');
    const dmEpoch0 = rt.Storage.getRegexRuleEpoch('dream');
    const zyCssRev0 = rt.Storage.getRegexGlobalCssRevision('zhiyu');
    const dmCssRev0 = rt.Storage.getRegexGlobalCssRevision('dream');

    const events = [];
    const unsub = rt.Storage.onRegexGlobalCssChanged((evt) => events.push(evt));

    // 保存并启用知屿全局 CSS（即使传入 scope: 'dream' 干扰字段也必须被参数 cleanScope 覆盖隔离）
    const savedZy = await rt.Storage.saveRegexGlobalCss('zhiyu', {
      scope: 'dream',
      enabled: true,
      css: '.zy-phone { border-radius: 14px; padding: 10px; }'
    });
    assert.equal(savedZy.scope, 'zhiyu');
    assert.equal(savedZy.enabled, true);
    assert.ok(savedZy.css.includes('.zy-phone'));

    // 规则 Epoch 不变，CSS Revision 仅知屿递增
    assert.equal(rt.Storage.getRegexRuleEpoch('zhiyu'), zyEpoch0);
    assert.equal(rt.Storage.getRegexRuleEpoch('dream'), dmEpoch0);
    assert.equal(rt.Storage.getRegexGlobalCssRevision('zhiyu'), zyCssRev0 + 1);
    assert.equal(rt.Storage.getRegexGlobalCssRevision('dream'), dmCssRev0);

    // 同步读取验证
    const syncDm = rt.Storage.getRegexGlobalCssSync('dream');
    assert.equal(syncDm.enabled, false);
    assert.equal(syncDm.css, '');

    // 保存织梦独立全局 CSS
    const savedDm = await rt.Storage.saveRegexGlobalCss('dream', {
      enabled: true,
      css: '.dm-scroll { background: #1e1b4b; color: #f8fafc; }'
    });
    assert.equal(savedDm.scope, 'dream');
    assert.equal(rt.Storage.getRegexGlobalCssRevision('dream'), dmCssRev0 + 1);
    assert.equal((await rt.Storage.getRegexGlobalCss('zhiyu')).css.includes('dm-scroll'), false);

    // 空 CSS 不允许直接启用；非法语法阻止保存
    await assert.rejects(() => rt.Storage.saveRegexGlobalCss('zhiyu', { enabled: true, css: '   ' }), /填写有效/);
    await assert.rejects(() => rt.Storage.saveRegexGlobalCss('zhiyu', { enabled: true, css: '.bad { color: red;' }), /闭合/);
    await assert.rejects(() => rt.Storage.saveRegexGlobalCss('invalid', { enabled: true, css: '.a{color:red}' }), /非法.*作用域/);

    // 9.1~9.3 规则导出不包含 globalCss；规则导入不影响已保存的 globalCss
    const rZy = await rt.Regex.createRegexRule('zhiyu', {
      name: '外框',
      pattern: '\\[BOX\\]',
      flags: 'g',
      replacement: '<div class="zy-phone">',
      enabled: true
    });
    const exportRes = rt.Transfer.buildRegexExportPayload('zhiyu', [rZy]);
    assert.equal('globalCss' in exportRes.payload, false, '9.1 统一规则导出协议不得夹带全局 CSS');
    assert.equal(exportRes.jsonText.includes('zy-phone'), true); // 规则里的 class 名
    assert.equal(exportRes.jsonText.includes('border-radius: 14px'), false, '全局 CSS 样式表正文不得混入规则 JSON');

    const validatedImp = rt.Transfer.validateRegexImportPayload(exportRes.payload);
    const analysis = await rt.Transfer.detectRegexImportConflicts('dream', validatedImp);
    const plan = rt.Transfer.buildRegexImportPlan('dream', analysis, { preserveEnabled: false });
    await rt.Transfer.commitRegexImportPlan('dream', plan);

    const dmAfterImp = await rt.Storage.getRegexGlobalCss('dream');
    assert.equal(dmAfterImp.enabled, true);
    assert.ok(dmAfterImp.css.includes('.dm-scroll'), '导入规则不得覆盖目标业务全局 CSS');

    assert.ok(events.length >= 2);
    unsub();
  } finally {
    rt.cleanup();
  }
});

// ============================================================
// 2. 全局 CSS 结构校验分类、安全过滤、层叠优先级与联合预算上限
// ============================================================
await runTest('2. 全局 CSS 语法诊断分类、安全净化拦截、层叠优先级与全局+局部联合上限', async () => {
  const rt = createTestRuntime();
  try {
    // a. 合法复杂样式
    const okIns = rt.Preview.inspectGlobalCss(`
      :root { --accent: #ec4899; }
      .phone-shell .msg-bubble:hover {
        border: 1px solid var(--accent);
        background: linear-gradient(135deg, #fff1f2, #ffe4e6);
        animation: fadeIn 0.25s ease 1;
      }
      @media (max-width: 480px) {
        .phone-shell { padding: 8px; }
      }
      @keyframes fadeIn {
        from { opacity: 0; }
        to { opacity: 1; }
      }
    `);
    assert.equal(okIns.valid, true);
    assert.equal(okIns.blockingErrors.length, 0);
    assert.equal(okIns.securityWarnings.length, 0);
    assert.ok(okIns.sanitizedCss.includes('--accent'));
    assert.ok(okIns.sanitizedCss.includes('@keyframes fadeIn'));

    // b. 阻塞性结构错误
    const errIns = rt.Preview.inspectGlobalCss('.broken { color: red; /* 未闭合注释');
    assert.equal(errIns.valid, false);
    assert.ok(errIns.blockingErrors.length >= 1);

    const strayDeclIns = rt.Preview.inspectGlobalCss('color: red;');
    assert.equal(strayDeclIns.valid, false);
    assert.ok(strayDeclIns.blockingErrors.length >= 1);

    const overLenIns = rt.Preview.inspectGlobalCss('.a { color: red; }\n' + '/* ' + 'x'.repeat(33000) + ' */');
    assert.equal(overLenIns.overLimit, true);
    assert.equal(overLenIns.valid, false);

    // c. 安全限制 vs 不支持语法分类
    const secIns = rt.Preview.inspectGlobalCss(`
      @import url("https://evil.com/x.css");
      @font-face { font-family: BadFont; }
      .card {
        background-image: url(https://evil.com/track.png);
        width: expression(alert(1));
        color: #111827;
        position: fixed;
        z-index: 999999;
      }
    `);
    assert.equal(secIns.blockingErrors.length, 0, '可降级/拦截项不阻止保存，仅归入安全/兼容提示');
    assert.ok(secIns.securityWarnings.some((w) => w.includes('@import')));
    assert.ok(secIns.securityWarnings.some((w) => w.includes('url') || w.includes('外链')));
    assert.ok(secIns.securityWarnings.some((w) => w.includes('expression')));
    assert.ok(secIns.unsupportedFeatures.some((w) => w.includes('@font-face') || w.includes('fixed') || w.includes('z-index')));
    assert.equal(/expression|evil\.com|@import|fixed/i.test(secIns.sanitizedCss), false);
    assert.ok(secIns.sanitizedCss.includes('color: #111827'));

    // d. CSS 层叠顺序：宿主默认主题 < 全局 CSS < 单组件 <style> < 内联 style
    const sanRes = rt.Preview.sanitizeHtmlFragment(
      '<style>.card { color: rgb(1, 2, 3); padding: 12px; }</style><div class="card" style="color: rgb(9, 9, 9);">Hi</div>',
      {
        allowHtml: true,
        applyGlobalCss: true,
        globalCssText: '.card { color: rgb(4, 5, 6); border-radius: 10px; }'
      }
    );
    const srcdoc = rt.Preview.buildIsolatedPreviewSrcdoc(sanRes, { themeMode: 'light' });
    const basePos = srcdoc.indexOf('data-aiw-base-theme="true"');
    const globalPos = srcdoc.indexOf('data-aiw-global-css="true"');
    const localPos = srcdoc.indexOf('data-aiw-local-css="true"');
    const bodyPos = srcdoc.indexOf('<body>');
    const inlinePos = srcdoc.indexOf('color: rgb(9, 9, 9)');
    assert.ok(basePos > 0 && globalPos > basePos && localPos > globalPos && bodyPos > localPos && inlinePos > bodyPos, '样式注入层级顺序必须严格正确');
    assert.ok(srcdoc.includes('border-radius: 10px'));

    // e. 全局 + 局部 CSS 联合预算上限不可翻倍放宽（18000 + 18000 > 32768）
    const bigGlobalRules = Array.from({ length: 220 }, (_, i) => `.g${i} { padding: 4px; color: #111; }`).join('\n');
    const bigLocalRules = Array.from({ length: 210 }, (_, i) => `.l${i} { margin: 4px; color: #222; }`).join('\n');
    const overRuleCombo = rt.Renderer.sanitizeAndBuildComponentSpec(
      `<div class="box"><style>${bigLocalRules}</style>hi</div>`,
      rt.doc.body,
      {
        scope: 'zhiyu',
        globalCssSpec: rt.Preview.inspectGlobalCss(bigGlobalRules)
      }
    );
    assert.equal(overRuleCombo.ok, false);
    assert.equal(overRuleCombo.reason, 'OVER_LIMIT_CSS_RULES');

    const longCommentOrRulesA = Array.from({ length: 180 }, (_, i) => `.ga_${i} { padding: ${i % 10}px; background-color: rgba(10, 20, 30, 0.5); border-bottom: 1px solid #cccccc; }`).join('\n');
    const longRulesB = Array.from({ length: 180 }, (_, i) => `.la_${i} { padding: ${i % 10}px; background-color: rgba(40, 50, 60, 0.5); border-top: 1px solid #dddddd; }`).join('\n');
    const totalRawChars = longCommentOrRulesA.length + longRulesB.length;
    assert.ok(longCommentOrRulesA.length < 32768 && longRulesB.length < 32768 && totalRawChars > 32768);
    const overCharCombo = rt.Renderer.sanitizeAndBuildComponentSpec(
      `<div class="box"><style>${longRulesB}</style>hi</div>`,
      rt.doc.body,
      {
        scope: 'zhiyu',
        globalCssSpec: rt.Preview.inspectGlobalCss(longCommentOrRulesA)
      }
    );
    assert.equal(overCharCombo.ok, false);
    assert.equal(overCharCombo.reason, 'OVER_LIMIT_CSS_LENGTH');
  } finally {
    rt.cleanup();
  }
});

// ============================================================
// 3. 固定组合案例 A/B、多组件间隔排版、残缺/失配降级、代码保护与 XSS 加固
// ============================================================
await runTest('3. 组合组件用例 A(手机聊天气泡)/B(记忆折叠区)、多组件间隔、缺闭合防吞文与代码隔离保护', async () => {
  const rt = createTestRuntime();
  try {
    await rt.Storage.saveRegexGlobalCss('zhiyu', {
      enabled: true,
      css: `
        .phone-card { border-radius: 16px; border: 1px solid rgba(236,72,153,0.3); padding: 12px; }
        .msg-row.peer { color: #374151; margin-bottom: 6px; }
        .msg-row.self { color: #be185d; text-align: right; }
        .mem-box { border: 1px dashed #6366f1; padding: 10px; border-radius: 12px; }
        .mem-item { padding: 4px 6px; font-size: 13px; }
      `
    });

    // 案例 A：手机聊天组件（4 条规则顺序组合）
    const rA1 = await rt.Regex.createRegexRule('zhiyu', { name: '手机外框开始', pattern: '\\[手机界面\\]', flags: 'g', replacement: '<div class="phone-card">', enabled: true });
    const rA2 = await rt.Regex.createRegexRule('zhiyu', { name: '手机外框结束', pattern: '\\[/手机界面\\]', flags: 'g', replacement: '</div>', enabled: true });
    const rA3 = await rt.Regex.createRegexRule('zhiyu', { name: '对方消息', pattern: '\\[对方消息\\]([\\s\\S]*?)\\[/对方消息\\]', flags: 'g', replacement: '<div class="msg-row peer"><span>$1</span></div>', enabled: true });
    const rA4 = await rt.Regex.createRegexRule('zhiyu', { name: '我方消息', pattern: '\\[我方消息\\]([\\s\\S]*?)\\[/我方消息\\]', flags: 'g', replacement: '<div class="msg-row self"><span>$1</span></div>', enabled: true });

    // 案例 B：记忆区折叠组件（4 条规则顺序组合 + details/summary 嵌套）
    const rB1 = await rt.Regex.createRegexRule('zhiyu', { name: '记忆区开始', pattern: '\\[记忆区\\]', flags: 'g', replacement: '<section class="mem-box"><details open><summary>记忆归档</summary><div class="mem-list">', enabled: true });
    const rB2 = await rt.Regex.createRegexRule('zhiyu', { name: '记忆区结束', pattern: '\\[/记忆区\\]', flags: 'g', replacement: '</div></details></section>', enabled: true });
    const rB3 = await rt.Regex.createRegexRule('zhiyu', { name: '短期记忆', pattern: '\\[短期记忆\\]([\\s\\S]*?)\\[/短期记忆\\]', flags: 'g', replacement: '<div class="mem-item short">$1</div>', enabled: true });
    const rB4 = await rt.Regex.createRegexRule('zhiyu', { name: '约定记忆', pattern: '\\[约定\\]([\\s\\S]*?)\\[/约定\\]', flags: 'g', replacement: '<div class="mem-item promise">$1</div>', enabled: true });

    const comboText = [
      '开场白说明。',
      '',
      '[手机界面]',
      '[对方消息]晚上十点老地方见？[/对方消息]',
      '[我方消息]没问题，我带上伞。<script>alert(1)</script><style></style>[/我方消息]',
      '[/手机界面]',
      '',
      '中间还有一段普通 **Markdown** 正文。',
      '',
      '[记忆区]',
      '[短期记忆]今天下雨[/短期记忆]',
      '[约定]十点见面[/约定]',
      '[/记忆区]',
      '',
      '```markdown\n[手机界面]\n[对方消息]代码块内严禁被替换[/对方消息]\n[/手机界面]\n```',
      '',
      '结尾说明。'
    ].join('\n');

    const pres = await rt.Pipeline.prepareMessagePresentation({
      scope: 'zhiyu',
      contextId: 'combo_ctx',
      conversationId: 'conv_1',
      messageId: 'm_combo_1',
      message: { id: 'm_combo_1', role: 'assistant', content: comboText }
    });
    assert.equal(pres.status, 'ready');

    const host = rt.doc.createElement('div');
    rt.doc.body.appendChild(host);
    const ctrl = rt.Renderer.createMessageRenderController({
      scope: 'zhiyu',
      contextId: 'combo_ctx',
      conversationId: 'conv_1',
      messageId: 'm_combo_1',
      messageRevision: pres.messageRevision,
      container: host,
      rawContent: comboText,
      renderFallbackMarkdown: simpleMarkdownFallback
    });
    const renderRes = ctrl.renderMessagePresentation(pres);
    assert.equal(renderRes.mode, 'mixed');
    const iframes = host.querySelectorAll('iframe.aiw-regex-comp-iframe');
    assert.equal(iframes.length, 2, '同一条消息中两段独立组合组件应分别生成 2 个隔离 iframe');

    const docA = assertStrictIframeSandbox(iframes[0]);
    assert.ok(docA.includes('phone-card'));
    assert.ok(docA.includes('晚上十点老地方见？'));
    assert.ok(docA.includes('没问题，我带上伞。'));
    assert.ok(docA.includes('data-aiw-global-css="true"'));
    assert.equal(docA.includes('alert(1)'), false, '动态捕获内容中的 XSS 必须彻底清除');

    const docB = assertStrictIframeSandbox(iframes[1]);
    assert.ok(docB.includes('<section class="mem-box"><details open=""><summary>记忆归档</summary>'));
    assert.ok(docB.includes('今天下雨'));
    assert.ok(docB.includes('十点见面'));

    // 外部普通正文完整保留，且不受代码块保护影响
    assert.ok(host.textContent.includes('开场白说明。'));
    assert.ok(host.textContent.includes('中间还有一段普通'));
    assert.ok(host.textContent.includes('代码块内严禁被替换'));
    assert.ok(host.textContent.includes('结尾说明。'));
    assert.equal(rt.observedHostMutations.length, 0, '宿主页面不得泄漏任何组件脚本或图片节点');

    ctrl.disposeMessageRenderer();
    host.remove();

    // 禁用 rA2（缺少结束闭合规则）时，不得误将整条消息吞进半截组件，应安全回退保留后续正文
    await rt.Regex.setRegexRuleEnabled('zhiyu', rA2.id, false);
    const brokenMsg = '[手机界面]\n[对方消息]孤立子块[/对方消息]\n\n后续正常对话内容绝不可丢失。';
    const brokenPres = await rt.Pipeline.prepareMessagePresentation({
      scope: 'zhiyu',
      contextId: 'combo_ctx',
      conversationId: 'conv_1',
      messageId: 'm_broken_1',
      message: { id: 'm_broken_1', role: 'assistant', content: brokenMsg }
    });
    const brokenHost = rt.doc.createElement('div');
    rt.doc.body.appendChild(brokenHost);
    const brokenCtrl = rt.Renderer.createMessageRenderController({
      scope: 'zhiyu',
      contextId: 'combo_ctx',
      conversationId: 'conv_1',
      messageId: 'm_broken_1',
      messageRevision: brokenPres.messageRevision,
      container: brokenHost,
      rawContent: brokenMsg,
      renderFallbackMarkdown: simpleMarkdownFallback
    });
    const brokenRes = brokenCtrl.renderMessagePresentation(brokenPres);
    assert.equal(brokenRes.mode, 'markdown', '缺少外框闭合标签时不得抽出残缺子块 iframe 吞没正文');
    assert.equal(brokenHost.querySelectorAll('iframe').length, 0);
    assert.ok(brokenHost.textContent.includes('后续正常对话内容绝不可丢失。'));
    brokenCtrl.disposeMessageRenderer();
    brokenHost.remove();

    // 显式清理避免影响后面用例
    for (const r of [rA1, rA2, rA3, rA4, rB1, rB2, rB3, rB4]) {
      await rt.Regex.deleteRegexRule('zhiyu', r.id);
    }
  } finally {
    rt.cleanup();
  }
});

// ============================================================
// 4. 实时聊天全局 CSS 热更新（零 Worker 重跑 + 跨作用域零污染 + 开关默认关闭）
// ============================================================
await runTest('4. 实时聊天全局 CSS 热更新不重跑 Worker、不影响另一业务且默认开关保持关闭', async () => {
  const rt = createTestRuntime({ workerDelayMs: 10 });
  try {
    // 默认关闭验证
    const initFlags = rt.Renderer.getTestFlags();
    assert.equal(initFlags.zhiyu, false);
    assert.equal(initFlags.dream, false);

    await rt.Regex.createRegexRule('zhiyu', {
      name: '卡片组件',
      pattern: '\\[CARD:(.*?)\\]',
      flags: 'g',
      replacement: '<div class="zy-card">$1</div>',
      enabled: true
    });
    await rt.Regex.createRegexRule('dream', {
      name: '织梦卡片',
      pattern: '\\[DM:(.*?)\\]',
      flags: 'g',
      replacement: '<div class="dm-card">$1</div>',
      enabled: true
    });

    await rt.Storage.saveRegexGlobalCss('zhiyu', {
      enabled: true,
      css: '.zy-card { color: rgb(10, 20, 30); }'
    });
    await rt.Storage.saveRegexGlobalCss('dream', {
      enabled: true,
      css: '.dm-card { color: rgb(90, 80, 70); }'
    });

    const chat = await rt.Storage.createChat({
      title: '知屿热更新样式测试',
      messages: [
        { id: 'zy_m1', role: 'assistant', content: '[CARD:测试卡片内容]', model: 'm', createdAt: 1000 }
      ]
    });
    await rt.showAiWorkspacePage();
    await rt.Workspace.loadChatIntoState(rt.doc.getElementById('ai-workspace-page'), chat.id);

    // 默认不触发正式渲染
    assert.equal(rt.doc.querySelectorAll('#aiw-message-list iframe').length, 0);

    // 开启知屿测试开关（保持织梦关闭）
    rt.Renderer.setScopeRenderEnabled('zhiyu', true);
    const renderedOk = await waitUntil(() => rt.doc.querySelectorAll('#aiw-message-list iframe').length === 1);
    assert.equal(renderedOk, true);
    const frame1 = rt.doc.querySelector('.aiw-msg-row[data-msg-id="zy_m1"] iframe');
    const src1 = assertStrictIframeSandbox(frame1);
    assert.ok(src1.includes('color: rgb(10, 20, 30)'));
    assert.equal(src1.includes('rgb(90, 80, 70)'), false, '织梦全局 CSS 绝不可串入知屿');

    const workerCountAfterInitial = rt.workerStats.createdCount;
    const ruleEpochBefore = rt.Storage.getRegexRuleEpoch('zhiyu');

    // 修改织梦全局 CSS 不应触发知屿重渲染，也不影响知屿 styleRevision
    await rt.Storage.saveRegexGlobalCss('dream', {
      enabled: true,
      css: '.dm-card { color: rgb(111, 222, 123); }'
    });
    await sleep(35);
    assert.equal(rt.workerStats.createdCount, workerCountAfterInitial);
    assert.ok(rt.doc.querySelector('.aiw-msg-row[data-msg-id="zy_m1"] iframe').srcdoc.includes('rgb(10, 20, 30)'));

    // 修改知屿全局 CSS：应当立刻重建 srcdoc，且零 Worker 重新执行！
    await rt.Storage.saveRegexGlobalCss('zhiyu', {
      enabled: true,
      css: '.zy-card { color: rgb(200, 100, 50); border-radius: 18px; }'
    });
    const styleHotUpdated = await waitUntil(() => {
      const f = rt.doc.querySelector('.aiw-msg-row[data-msg-id="zy_m1"] iframe');
      return f && (f.srcdoc || '').includes('rgb(200, 100, 50)');
    });
    assert.equal(styleHotUpdated, true, '修改知屿全局 CSS 后应重建组件 iframe');
    assert.equal(rt.workerStats.createdCount, workerCountAfterInitial, '仅样式变更绝不得重跑 Worker 正则管线');
    assert.equal(rt.Storage.getRegexRuleEpoch('zhiyu'), ruleEpochBefore);

    // 停用知屿全局 CSS：保留组件 HTML，移除全局 CSS 注入，同样零 Worker 重跑
    await rt.Storage.setRegexGlobalCssEnabled('zhiyu', false);
    const styleDisabledUpdated = await waitUntil(() => {
      const f = rt.doc.querySelector('.aiw-msg-row[data-msg-id="zy_m1"] iframe');
      return f && (f.srcdoc || '').includes('测试卡片内容') && !(f.srcdoc || '').includes('rgb(200, 100, 50)');
    });
    assert.equal(styleDisabledUpdated, true);
    assert.equal(rt.workerStats.createdCount, workerCountAfterInitial);

    // 织梦对话中验证织梦全局 CSS 热更新（零 Worker 重跑）
    const story = await rt.Storage.saveDreamStory({
      storyTitle: '织梦样式联动测试',
      roleName: '星弦',
      messages: [
        { id: 'dm_m1', role: 'assistant', content: '[DM:织梦正文卡片]', model: 'dm', createdAt: 2000 }
      ]
    });
    rt.doc.querySelector('.aiw-nav-item[data-nav="dream"]').click();
    await waitUntil(() => !!rt.doc.querySelector(`[data-dream-save-id="${story.id}"]`));
    rt.doc.querySelector(`[data-dream-save-id="${story.id}"]`).click();
    await waitUntil(() => !!rt.doc.getElementById('aiw-dream-story-main'));

    rt.Renderer.setScopeRenderEnabled('dream', true);
    const dmRendered = await waitUntil(() => rt.doc.querySelectorAll('#aiw-dream-story-main iframe').length === 1);
    assert.equal(dmRendered, true);
    const dmWorkersAfterInitial = rt.workerStats.createdCount;
    assert.ok(rt.doc.querySelector('#aiw-dream-story-main [data-dream-msg-id="dm_m1"] iframe').srcdoc.includes('rgb(111, 222, 123)'));

    await rt.Storage.saveRegexGlobalCss('dream', {
      enabled: true,
      css: '.dm-card { color: rgb(12, 34, 56); }'
    });
    const dmHotUpdated = await waitUntil(() => {
      const f = rt.doc.querySelector('#aiw-dream-story-main [data-dream-msg-id="dm_m1"] iframe');
      return f && (f.srcdoc || '').includes('rgb(12, 34, 56)');
    });
    assert.equal(dmHotUpdated, true);
    assert.equal(rt.workerStats.createdCount, dmWorkersAfterInitial, '织梦仅修改全局 CSS 不得重跑 Worker');
  } finally {
    rt.Renderer.setScopeRenderEnabled('zhiyu', false);
    rt.Renderer.setScopeRenderEnabled('dream', false);
    rt.cleanup();
  }
});

// ============================================================
// 5. UI 集成测试：全局 CSS 入口与编辑器、单条预览开关、组合测试弹窗、新建/编辑回归
// ============================================================
await runTest('5. UI 流程：全局 CSS 编辑器（含报错保草稿/复制）、单条预览「应用全局 CSS」、组合测试弹窗与新建/编辑无回归', async () => {
  const rt = createTestRuntime({ workerDelayMs: 5 });
  try {
    // 准备两条知屿规则，一条织梦规则（验证组合测试不串台）
    const rOpen = await rt.Regex.createRegexRule('zhiyu', {
      name: '卡片头',
      pattern: '\\[PANEL\\]',
      flags: 'g',
      replacement: '<div class="ui-panel">',
      enabled: true
    });
    await rt.Regex.createRegexRule('zhiyu', {
      name: '卡片体',
      pattern: '\\[ITEM:(.*?)\\]',
      flags: 'g',
      replacement: '<span class="ui-item">$1</span>',
      enabled: true
    });
    await rt.Regex.createRegexRule('zhiyu', {
      name: '卡片尾',
      pattern: '\\[/PANEL\\]',
      flags: 'g',
      replacement: '</div>',
      enabled: true
    });
    await rt.Regex.createRegexRule('zhiyu', {
      name: '已停用规则不应执行',
      pattern: 'NEVER_RUN',
      flags: 'g',
      replacement: 'LEAKED',
      enabled: false
    });
    await rt.Regex.createRegexRule('dream', {
      name: '织梦干扰规则',
      pattern: 'NEVER_RUN',
      flags: 'g',
      replacement: 'DREAM_LEAKED',
      enabled: true
    });

    const hostRoot = rt.doc.createElement('div');
    rt.doc.body.appendChild(hostRoot);
    rt.mountRegexManagementPage(hostRoot, 'zhiyu');
    await waitUntil(() => !!hostRoot.querySelector('[data-regex-action="global-css"]'));

    // 5a. 点击「全局 CSS」卡片打开编辑器 -> 错误 CSS 保存被拦截且原文本保留 -> 修正后保存成功
    hostRoot.querySelector('[data-regex-action="global-css"]').click();
    await waitUntil(() => !!rt.doc.querySelector('[data-gcss="textarea"]'));
    const gTa = rt.doc.querySelector('[data-gcss="textarea"]');
    const gEnabled = rt.doc.querySelector('[data-gcss="enabled"]');
    const gSave = rt.doc.querySelector('[data-gcss="save"]');

    const badCssText = '  .ui-panel { color: red; /* 未闭合';
    gTa.value = badCssText;
    gTa.dispatchEvent(new rt.win.Event('input', { bubbles: true }));
    gEnabled.checked = true;
    gEnabled.dispatchEvent(new rt.win.Event('change', { bubbles: true }));
    gSave.click();
    await sleep(20);
    // 弹窗未关闭，原文一字不丢保留，且写入提示
    assert.ok(rt.doc.querySelector('[data-gcss="textarea"]'), '失败保存不得关闭全局 CSS 弹窗');
    assert.equal(rt.doc.querySelector('[data-gcss="textarea"]').value, badCssText, '保存失败不得丢失用户原始草稿');
    assert.ok(rt.doc.querySelector('[data-gcss="save-error"]').textContent.length > 0);

    // 修正后复制 & 保存
    gTa.value = '.ui-panel { padding: 14px; border-radius: 12px; }\n.ui-item { color: rgb(22, 163, 74); }';
    gTa.dispatchEvent(new rt.win.Event('input', { bubbles: true }));
    rt.doc.querySelector('[data-gcss="copy"]').click();
    await sleep(10);
    assert.ok(rt.getClipboard().includes('.ui-panel'));
    gSave.click();
    await waitUntil(() => !rt.doc.querySelector('[data-gcss="textarea"]'));
    const savedCfg = await rt.Storage.getRegexGlobalCss('zhiyu');
    assert.equal(savedCfg.enabled, true);
    assert.ok(savedCfg.css.includes('.ui-item'));

    // 5b. 点击「新建正则」弹窗正常打开（验证 8-F1 回归无异常）
    hostRoot.querySelector('[data-regex-action="new"]').click();
    await waitUntil(() => !!rt.doc.querySelector('[data-re="ed-name"]'));
    assert.ok(rt.doc.querySelector('[data-re="ed-name"]'));
    rt.doc.querySelector('[data-re="ed-cancel"]').click();
    await sleep(15);

    // 5c. 点击已有规则「编辑」打开单条编辑器：
    // 验证局部 HTML 标签非阻塞提示 + 「应用全局 CSS」复选框仅影响预览（零 Worker 重跑、不改全局 CSS 开关）
    hostRoot.querySelector(`[data-regex-edit="${rOpen.id}"]`).click();
    await waitUntil(() => !!rt.doc.querySelector('[data-re="preview-apply-global-css"]'));
    const applyGlobalChk = rt.doc.querySelector('[data-re="preview-apply-global-css"]');
    assert.equal(applyGlobalChk.checked, true, '初始应同步当前业务全局 CSS 启用状态');

    rt.doc.querySelector('[data-re="test-input"]').value = '[PANEL]';
    rt.doc.querySelector('[data-re="test-input"]').dispatchEvent(new rt.win.Event('input', { bubbles: true }));
    rt.doc.querySelector('[data-re="test-run-btn"]').click();
    await waitUntil(() => rt.doc.querySelector('[data-re="test-status-box"]').textContent.includes('匹配成功'));
    assert.equal(rt.doc.querySelector('[data-re="preview-partial-hint"]').style.display, 'block', '单条起始标签输出应给出非阻塞组合提示');

    // 切换到完整标签内容与 HTML 预览模式，测试全局 CSS 预览开关零 Worker 重跑
    const gPatEl = rt.doc.querySelector('[data-re="general-pattern"]');
    const gRepEl = rt.doc.querySelector('[data-re="general-replacement"]');
    const tInEl = rt.doc.querySelector('[data-re="test-input"]');
    gPatEl.value = '\\[SELF_CARD:(.*?)\\]';
    gPatEl.dispatchEvent(new rt.win.Event('input', { bubbles: true }));
    gRepEl.value = '<div class="ui-panel">$1</div>';
    gRepEl.dispatchEvent(new rt.win.Event('input', { bubbles: true }));
    tInEl.value = '[SELF_CARD:完整单组件]';
    tInEl.dispatchEvent(new rt.win.Event('input', { bubbles: true }));
    rt.doc.querySelector('[data-preview-mode="html"]').click();
    rt.doc.querySelector('[data-re="test-run-btn"]').click();
    await waitUntil(() => !!rt.doc.querySelector('[data-re="preview-host"] iframe'));
    const pvIframe1 = rt.doc.querySelector('[data-re="preview-host"] iframe');
    assert.ok(pvIframe1 && pvIframe1.srcdoc.includes('padding: 14px'));

    const workerCallsBeforeToggle = rt.workerStats.postMessageCount;
    applyGlobalChk.checked = false;
    applyGlobalChk.dispatchEvent(new rt.win.Event('change', { bubbles: true }));
    await sleep(20);
    assert.equal(rt.workerStats.postMessageCount, workerCallsBeforeToggle, '切换单条预览应用全局 CSS 不得重跑 Worker');
    assert.equal(rt.doc.querySelector('[data-re="preview-host"] iframe').srcdoc.includes('padding: 14px'), false);
    assert.equal((await rt.Storage.getRegexGlobalCss('zhiyu')).enabled, true, '预览切换绝不得修改已保存的全局 CSS 开关');

    rt.doc.querySelector('[data-re="ed-cancel"]').click();
    await sleep(15);

    // 5d. 打开「组合测试」弹窗：串联执行所有已启用知屿规则并预览，不修改数据，关闭后清理 iframe
    // 清理之前临时规则只保留 rOpen + 卡片体 + 卡片尾 + 停用规则
    hostRoot.querySelector('[data-regex-action="combined-test"]').click();
    await waitUntil(() => !!rt.doc.querySelector('[data-combo="input"]'));
    await waitUntil(() => rt.doc.querySelector('[data-combo="rules-summary"]').textContent.includes('已启用 3 条'));

    const comboInput = rt.doc.querySelector('[data-combo="input"]');
    comboInput.value = '前缀文字 [PANEL][ITEM:项目一] NEVER_RUN[/PANEL] 后缀文字';
    comboInput.dispatchEvent(new rt.win.Event('input', { bubbles: true }));
    rt.doc.querySelector('[data-combo="run"]').click();

    await waitUntil(() => !!rt.doc.querySelector('[data-combo="pv-host"] iframe'));
    const comboOut = rt.doc.querySelector('[data-combo="output"]').textContent;
    assert.ok(comboOut.includes('<div class="ui-panel"><span class="ui-item">项目一</span> NEVER_RUN</div>'));
    assert.equal(comboOut.includes('LEAKED'), false);
    assert.equal(comboOut.includes('DREAM_LEAKED'), false);

    const comboIframe = rt.doc.querySelector('[data-combo="pv-host"] iframe');
    const comboSrcdoc = assertStrictIframeSandbox(comboIframe);
    assert.ok(comboSrcdoc.includes('padding: 14px'));
    assert.ok(comboSrcdoc.includes('项目一'));

    // 切换组合测试里的「应用全局 CSS」开关，无需重跑 Worker
    const comboWorkerBefore = rt.workerStats.postMessageCount;
    const comboChk = rt.doc.querySelector('[data-combo="apply-global-css"]');
    comboChk.checked = false;
    comboChk.dispatchEvent(new rt.win.Event('change', { bubbles: true }));
    await sleep(15);
    assert.equal(rt.workerStats.postMessageCount, comboWorkerBefore);
    assert.equal(rt.doc.querySelector('[data-combo="pv-host"] iframe').srcdoc.includes('padding: 14px'), false);

    // 关闭弹窗后清理预览 iframe
    rt.doc.querySelector('[data-combo="close"]').click();
    await sleep(15);
    assert.equal(rt.doc.querySelector('[data-combo="pv-host"]'), null);

    hostRoot._aiwRegexCleanup();
    hostRoot.remove();
  } finally {
    rt.cleanup();
  }
});

// 汇总输出
const passedCount = results.filter((r) => r.passed).length;
const failedCount = results.length - passedCount;
console.log(`\n第 10.4 阶段测试汇总：共 ${results.length} 组，通过 ${passedCount} 组，失败 ${failedCount} 组。`);
if (failedCount > 0) {
  process.exitCode = 1;
}
