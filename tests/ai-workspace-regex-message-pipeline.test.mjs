// tests/ai-workspace-regex-message-pipeline.test.mjs
// 知屿 / 织梦正则系统 第十阶段（10.2）原始消息与美化消息分离及公共展示数据管线自动化测试
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');

function readRepoFile(relPath) {
  return fs.readFileSync(path.join(ROOT_DIR, relPath), 'utf8');
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

// ============================================================
// 1. MiniDOM（用于回归 UI 挂载与无 DOM 执行污染检查）
// ============================================================
function createMiniDOM() {
  class MiniClassList {
    constructor(el) { this.el = el; }
    _set() {
      const raw = String(this.el._attrs.class || '').trim();
      return raw ? raw.split(/\s+/) : [];
    }
    _save(arr) { this.el._attrs.class = arr.join(' '); }
    add(...tokens) {
      const cur = new Set(this._set());
      tokens.forEach((t) => { if (t) cur.add(String(t)); });
      this._save([...cur]);
    }
    remove(...tokens) {
      const cur = new Set(this._set());
      tokens.forEach((t) => cur.delete(String(t)));
      this._save([...cur]);
    }
    contains(t) { return this._set().includes(String(t)); }
    toggle(t, force) {
      if (force === true) { this.add(t); return true; }
      if (force === false) { this.remove(t); return false; }
      if (this.contains(t)) { this.remove(t); return false; }
      this.add(t); return true;
    }
  }

  function matchSingleSelector(el, sel) {
    if (!el || el.nodeType !== 1) return false;
    const s = sel.trim();
    if (!s) return false;
    const parts = s.split(/(?=[.#\[])/);
    for (const part of parts) {
      if (!part) continue;
      if (part.startsWith('#')) {
        if (el.id !== part.slice(1)) return false;
      } else if (part.startsWith('.')) {
        if (!el.classList.contains(part.slice(1))) return false;
      } else if (part.startsWith('[')) {
        const m = part.match(/^\[([^=\]]+)(?:=["']?([^"'\]]*)["']?)?\]$/);
        if (!m) return false;
        const attrVal = el.getAttribute(m[1]);
        if (m[2] !== undefined) {
          if (attrVal !== m[2]) return false;
        } else if (attrVal === null) {
          return false;
        }
      } else {
        if (el.tagName.toLowerCase() !== part.toLowerCase()) return false;
      }
    }
    return true;
  }

  function matchSelectorList(el, selector) {
    return String(selector)
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean)
      .some((branch) => {
        const tokens = branch.split(/\s+/).filter(Boolean);
        if (tokens.length === 1) return matchSingleSelector(el, tokens[0]);
        if (!matchSingleSelector(el, tokens[tokens.length - 1])) return false;
        let idx = tokens.length - 2;
        let cur = el.parentNode;
        while (cur && idx >= 0) {
          if (matchSingleSelector(cur, tokens[idx])) idx--;
          cur = cur.parentNode;
        }
        return idx < 0;
      });
  }

  class MiniElement {
    constructor(tagName, ownerDocument) {
      this.nodeType = 1;
      this.tagName = String(tagName || 'div').toUpperCase();
      this.ownerDocument = ownerDocument;
      this.children = [];
      this.childNodes = this.children;
      this.parentNode = null;
      this._attrs = {};
      this._listeners = {};
      this.style = { cssText: '', setProperty: () => {} };
      this.classList = new MiniClassList(this);
      this.value = '';
      this.checked = false;
      this.disabled = false;
      this.files = [];
      this._textContent = '';
      this._innerHTML = '';
      this.dataset = new Proxy({}, {
        get: (_, prop) => {
          const k = 'data-' + String(prop).replace(/[A-Z]/g, (m) => '-' + m.toLowerCase());
          return this._attrs[k];
        },
        set: (_, prop, val) => {
          const k = 'data-' + String(prop).replace(/[A-Z]/g, (m) => '-' + m.toLowerCase());
          this._attrs[k] = String(val);
          return true;
        }
      });
    }
    get id() { return this._attrs.id || ''; }
    set id(v) { this._attrs.id = String(v); }
    get className() { return this._attrs.class || ''; }
    set className(v) { this._attrs.class = String(v); }
    get type() { return this._attrs.type || ''; }
    set type(v) { this._attrs.type = String(v); }
    get textContent() {
      if (this.children.length === 0) return this._textContent;
      return this.children.map((c) => c.textContent).join('');
    }
    set textContent(v) {
      this.children.length = 0;
      this._textContent = String(v == null ? '' : v);
      this._innerHTML = this._textContent;
    }
    get innerHTML() {
      if (this.children.length === 0) return this._innerHTML || this._textContent;
      return this.children.map((c) => c.outerHTML || c._innerHTML || c.textContent).join('');
    }
    set innerHTML(html) {
      if (this.ownerDocument && typeof this.ownerDocument._onInnerHtmlWrite === 'function') {
        this.ownerDocument._onInnerHtmlWrite(this, html);
      }
      this.children.length = 0;
      this._textContent = '';
      this._innerHTML = String(html == null ? '' : html);
      parseHtmlInto(this, this._innerHTML, this.ownerDocument);
    }
    setAttribute(k, v) {
      this._attrs[k] = String(v);
      if (k === 'value') this.value = String(v);
      if (k === 'checked') this.checked = true;
    }
    getAttribute(k) {
      if (k === 'value' && this.tagName === 'INPUT') return this.value;
      return Object.prototype.hasOwnProperty.call(this._attrs, k) ? this._attrs[k] : null;
    }
    hasAttribute(k) { return Object.prototype.hasOwnProperty.call(this._attrs, k); }
    removeAttribute(k) { delete this._attrs[k]; }
    appendChild(child) {
      if (!child) return child;
      if (child.parentNode) child.parentNode.removeChild(child);
      child.parentNode = this;
      this.children.push(child);
      return child;
    }
    insertBefore(newChild, refChild) {
      if (!refChild) return this.appendChild(newChild);
      const idx = this.children.indexOf(refChild);
      if (idx === -1) return this.appendChild(newChild);
      if (newChild.parentNode) newChild.parentNode.removeChild(newChild);
      newChild.parentNode = this;
      this.children.splice(idx, 0, newChild);
      return newChild;
    }
    removeChild(child) {
      const idx = this.children.indexOf(child);
      if (idx !== -1) {
        this.children.splice(idx, 1);
        child.parentNode = null;
      }
      return child;
    }
    remove() { if (this.parentNode) this.parentNode.removeChild(this); }
    addEventListener(type, fn) {
      if (!this._listeners[type]) this._listeners[type] = [];
      this._listeners[type].push(fn);
    }
    removeEventListener(type, fn) {
      if (!this._listeners[type]) return;
      this._listeners[type] = this._listeners[type].filter((f) => f !== fn);
    }
    dispatchEvent(evt) {
      const eventObj = evt && typeof evt === 'object' ? evt : { type: String(evt) };
      if (!eventObj.target) eventObj.target = this;
      eventObj.currentTarget = this;
      if (!eventObj.preventDefault) eventObj.preventDefault = () => {};
      if (!eventObj.stopPropagation) {
        eventObj.stopPropagation = () => { eventObj._stopped = true; };
      }
      const inlineHandler = this['on' + eventObj.type];
      if (typeof inlineHandler === 'function') {
        inlineHandler.call(this, eventObj);
      }
      const list = this._listeners[eventObj.type] ? [...this._listeners[eventObj.type]] : [];
      for (const fn of list) {
        fn.call(this, eventObj);
      }
      if (!eventObj._stopped && this.parentNode) {
        this.parentNode.dispatchEvent(eventObj);
      }
      return true;
    }
    click() {
      this.dispatchEvent({ type: 'click', target: this });
    }
    focus() {}
    scrollIntoView() {}
    querySelectorAll(sel) {
      const out = [];
      const visit = (node) => {
        for (const ch of node.children) {
          if (matchSelectorList(ch, sel)) out.push(ch);
          visit(ch);
        }
      };
      visit(this);
      return out;
    }
    querySelector(sel) { return this.querySelectorAll(sel)[0] || null; }
    closest(sel) {
      let cur = this;
      while (cur) {
        if (cur.nodeType === 1 && matchSelectorList(cur, sel)) return cur;
        cur = cur.parentNode;
      }
      return null;
    }
    getElementById(id) { return this.querySelector('#' + id); }
  }

  function parseHtmlInto(parent, html, doc) {
    const tokenRe = /<(\/)?([a-zA-Z0-9-]+)([^>]*)>|([^<]+)/g;
    const stack = [parent];
    const voidTags = new Set(['br', 'hr', 'img', 'input', 'meta', 'link', 'wbr', 'col']);
    let m;
    while ((m = tokenRe.exec(html)) !== null) {
      if (m[4]) {
        const cur = stack[stack.length - 1];
        if (cur && cur.children.length === 0) {
          cur._textContent += m[4]
            .replace(/&lt;/g, '<')
            .replace(/&gt;/g, '>')
            .replace(/&amp;/g, '&')
            .replace(/&quot;/g, '"');
        }
        continue;
      }
      const isClose = !!m[1];
      const tag = m[2].toLowerCase();
      const attrRaw = m[3] || '';
      if (isClose) {
        while (stack.length > 1) {
          const top = stack.pop();
          if (top.tagName.toLowerCase() === tag) break;
        }
        continue;
      }
      const el = new MiniElement(tag, doc);
      const attrRe = /([a-zA-Z0-9_:-]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+)))?/g;
      let am;
      while ((am = attrRe.exec(attrRaw)) !== null) {
        const k = am[1];
        if (k === '/') continue;
        const v = am[2] !== undefined ? am[2] : (am[3] !== undefined ? am[3] : (am[4] !== undefined ? am[4] : ''));
        el.setAttribute(k, v.replace(/&quot;/g, '"').replace(/&amp;/g, '&'));
      }
      stack[stack.length - 1].appendChild(el);
      const selfClose = attrRaw.trim().endsWith('/') || voidTags.has(tag);
      if (!selfClose) stack.push(el);
    }
  }

  const doc = {
    body: null,
    documentElement: null,
    _innerHtmlWrites: 0,
    _onInnerHtmlWrite: null,
    createElement: (tag) => new MiniElement(tag, doc),
    getElementById: (id) => doc.body.querySelector('#' + id),
    querySelector: (sel) => doc.body.querySelector(sel),
    querySelectorAll: (sel) => doc.body.querySelectorAll(sel),
    addEventListener: (t, fn) => doc.body.addEventListener(t, fn),
    removeEventListener: (t, fn) => doc.body.removeEventListener(t, fn)
  };
  doc.body = new MiniElement('body', doc);
  doc.documentElement = doc.body;
  return doc;
}

// ============================================================
// 2. 构建隔离测试 Sandbox（真实源码 + 真实 Worker 模拟器）
// ============================================================
function createTestHarness(options = {}) {
  const configStore = new Map();
  const dbMock = {
    config: {
      async get(key) {
        if (!configStore.has(key)) return undefined;
        return { key, value: structuredClone(configStore.get(key)) };
      },
      async put(record) {
        configStore.set(record.key, structuredClone(record.value));
        return record.key;
      },
      async delete(key) {
        configStore.delete(key);
      }
    }
  };

  const doc = createMiniDOM();
  const workerSource = readRepoFile('js/ai-workspace-regex-worker.js');

  const workerStats = {
    createdCount: 0,
    terminatedCount: 0,
    activeWorkers: new Set(),
    messageDelayMs: 0,
    delayByInputMatch: null,
    hangOnPattern: null,
    sendLateGhostAfterTerminate: false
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
            const customDelay = workerStats.delayByInputMatch(currentRequestMsg);
            if (typeof customDelay === 'number' && customDelay >= 0) {
              delay = customDelay;
            }
          }
          const deliver = () => {
            if (this._terminated) return;
            if (typeof this.onmessage === 'function') {
              this.onmessage({ data: structuredClone(payload) });
            }
          };
          const t = setTimeout(() => {
            this._pendingTimers.delete(t);
            deliver();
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
      const clonedMsg = structuredClone(msg);
      this._setCurrentMsg(clonedMsg);

      const hasHangRule = workerStats.hangOnPattern && Array.isArray(clonedMsg.rules) &&
        clonedMsg.rules.some((r) => r.pattern === workerStats.hangOnPattern);
      if (hasHangRule || (workerStats.hangOnPattern && clonedMsg.pattern === workerStats.hangOnPattern)) {
        if (workerStats.sendLateGhostAfterTerminate) {
          const savedHandler = () => this.onmessage;
          setTimeout(() => {
            const h = savedHandler();
            if (typeof h === 'function') {
              h({
                data: {
                  requestId: clonedMsg.requestId,
                  ok: true,
                  status: 'success',
                  output: 'LATE_GHOST_SHOULD_NOT_WIN',
                  results: [],
                  summary: { totalRules: 1, attemptedRules: 1, matchedRules: 1, failedRules: 0, durationMs: 99 }
                }
              });
            }
          }, 60);
        }
        return;
      }

      if (typeof this._workerSelf.onmessage === 'function') {
        this._workerSelf.onmessage({ data: clonedMsg });
      }
    }

    terminate() {
      if (this._terminated) return;
      this._terminated = true;
      workerStats.terminatedCount += 1;
      workerStats.activeWorkers.delete(this);
      for (const t of this._pendingTimers) {
        clearTimeout(t);
      }
      this._pendingTimers.clear();
    }
  }

  const sandbox = {
    console,
    setTimeout,
    clearTimeout,
    Promise,
    Date,
    Math,
    JSON,
    Number,
    String,
    Boolean,
    Array,
    Object,
    RegExp,
    Error,
    TextEncoder,
    TextDecoder,
    parseInt,
    isFinite,
    document: doc,
    db: dbMock,
    localStorage: {
      _map: new Map(),
      getItem(k) { return this._map.has(k) ? this._map.get(k) : null; },
      setItem(k, v) { this._map.set(k, String(v)); },
      removeItem(k) { this._map.delete(k); }
    },
    navigator: { clipboard: { writeText: async () => {} } },
    URL: {
      createObjectURL: () => 'blob:mock-url',
      revokeObjectURL: () => {}
    },
    Blob: class MockBlob {
      constructor(parts, opts) { this.parts = parts; this.type = opts && opts.type; }
    },
    Worker: options.disableWorker ? undefined : SimulatedWorker
  };
  sandbox.window = sandbox;
  sandbox.globalThis = sandbox;
  sandbox.self = sandbox;

  const ctx = vm.createContext(sandbox);
  const filesToLoad = [
    'js/ai-workspace-storage.js',
    'js/ai-workspace-ai.js',
    'js/ai-workspace-regex-tools.js',
    'js/ai-workspace-regex-test.js',
    'js/ai-workspace-regex-preview.js',
    'js/ai-workspace-regex-transfer.js'
  ];
  if (!options.omitEngine) {
    filesToLoad.push('js/ai-workspace-regex-engine.js');
  }
  if (!options.omitPipeline) {
    filesToLoad.push('js/ai-workspace-regex-message-pipeline.js');
  }
  filesToLoad.push('js/ai-workspace-settings.js');

  for (const file of filesToLoad) {
    vm.runInContext(readRepoFile(file), ctx, { filename: file });
  }

  return { sandbox, ctx, configStore, doc, workerStats };
}

// ============================================================
// 3. 第 10.2 阶段 30 项自动化测试用例
// ============================================================
const tests = [];
function test(name, fn) {
  tests.push({ name, fn });
}

test('01. 无启用规则时展示内容与原始消息一致且状态就绪', async () => {
  const { sandbox } = createTestHarness();
  const Pipe = sandbox.AiWorkspaceRegexMessagePipeline;
  const rawMsg = Object.freeze({ id: 'z_1', role: 'assistant', content: '你好，知屿世界', createdAt: 1000 });
  const pres = await Pipe.prepareMessagePresentation({
    scope: 'zhiyu',
    conversationId: 'chat_1',
    message: rawMsg
  });
  assert.equal(pres.status, 'ready');
  assert.equal(pres.changed, false);
  assert.equal(pres.rawContent, '你好，知屿世界');
  assert.equal(pres.displayContent, '你好，知屿世界');
  assert.equal(pres.contentTrust, 'untrusted');
  assert.equal(pres.isFallback, false);
  assert.equal(Pipe.isPresentationValid(pres), true);
});

test('02. 单条规则命中时仅展示字段变更而原始消息不变', async () => {
  const { sandbox } = createTestHarness();
  const Api = sandbox.AiWorkspaceRegex;
  const Pipe = sandbox.AiWorkspaceRegexMessagePipeline;

  await Api.createRegexRule('zhiyu', {
    name: '昵称美化', pattern: '\\[\\[name\\]\\]', flags: 'g', replacement: '阿屿', enabled: true
  });

  const rawMsg = { id: 'z_2', role: 'assistant', content: '你好，[[name]]！', createdAt: 2000 };
  const pres = await Pipe.prepareMessagePresentation({
    scope: 'zhiyu',
    conversationId: 'chat_2',
    message: rawMsg
  });

  assert.equal(pres.status, 'ready');
  assert.equal(pres.changed, true);
  assert.equal(pres.rawContent, '你好，[[name]]！');
  assert.equal(pres.displayContent, '你好，阿屿！');
  assert.equal(rawMsg.content, '你好，[[name]]！');
});

test('03. 多条规则顺序命中后仅生成独立展示模型，不污染原文', async () => {
  const { sandbox } = createTestHarness();
  const Api = sandbox.AiWorkspaceRegex;
  const Pipe = sandbox.AiWorkspaceRegexMessagePipeline;

  await Api.createRegexRule('dream', {
    name: '去动作标签', pattern: '\\*([^*]+)\\*', flags: 'g', replacement: '【$1】', enabled: true
  });
  await Api.createRegexRule('dream', {
    name: '补句号', pattern: '】$', flags: 'g', replacement: '】。', enabled: true
  });

  const rawMsg = { id: 'd_1', role: 'assistant', content: '*她轻轻抬眸*', createdAt: 3000 };
  const pres = await Pipe.prepareMessagePresentation({
    scope: 'dream',
    conversationId: 'story_1',
    message: rawMsg
  });

  assert.equal(pres.status, 'ready');
  assert.equal(pres.displayContent, '【她轻轻抬眸】。');
  assert.equal(pres.rawContent, '*她轻轻抬眸*');
  assert.equal(rawMsg.content, '*她轻轻抬眸*');
  assert.equal(pres.regexResult.matchedRules, 2);
});

test('04. 内容过滤规则隐藏部分正文后，原文与数据库消息均保持完整', async () => {
  const { sandbox } = createTestHarness();
  const Api = sandbox.AiWorkspaceRegex;
  const S = sandbox.AiWorkspaceStorage;
  const Pipe = sandbox.AiWorkspaceRegexMessagePipeline;

  const chat = await S.createChat('测试对话');
  const rawContent = '<thinking>内部草稿推理不应展示</thinking>正式回复给用户的内容。';
  chat.messages = [{ id: 'msg_hide_1', role: 'assistant', content: rawContent, createdAt: 4000 }];
  await S.saveChat(chat);

  await Api.createRegexRule('zhiyu', {
    name: '隐藏思考标签',
    pattern: '<thinking>[\\s\\S]*?<\\/thinking>',
    flags: 'g',
    replacement: '',
    enabled: true
  });

  const pres = await Pipe.prepareMessagePresentation({
    scope: 'zhiyu',
    conversationId: chat.id,
    message: chat.messages[0]
  });

  assert.equal(pres.displayContent, '正式回复给用户的内容。');
  assert.equal(pres.rawContent, rawContent);

  const stored = await S.getChat(chat.id);
  assert.equal(stored.messages[0].content, rawContent);
  assert.equal('displayContent' in stored.messages[0], false);
});

test('05. 最终展示结果为空字符串 "" 时合法保留，绝不自动回填原文', async () => {
  const { sandbox } = createTestHarness();
  const Api = sandbox.AiWorkspaceRegex;
  const Pipe = sandbox.AiWorkspaceRegexMessagePipeline;

  await Api.createRegexRule('zhiyu', {
    name: '整条隐藏', pattern: '^.*$', flags: 's', replacement: '', enabled: true
  });

  const rawMsg = { id: 'msg_empty_disp', role: 'assistant', content: '将被完全隐藏的内容', createdAt: 5000 };
  const pres = await Pipe.prepareMessagePresentation({
    scope: 'zhiyu',
    conversationId: 'chat_empty',
    message: rawMsg
  });

  assert.equal(pres.status, 'ready');
  assert.equal(pres.isFallback, false);
  assert.equal(pres.changed, true);
  assert.equal(pres.displayContent, '');
  assert.equal(pres.rawContent, '将被完全隐藏的内容');
  assert.equal(rawMsg.content, '将被完全隐藏的内容');
});

test('06. 原始消息对象冻结（Object.freeze）时执行全程不崩溃且不篡改原对象', async () => {
  const { sandbox } = createTestHarness();
  const Api = sandbox.AiWorkspaceRegex;
  const Pipe = sandbox.AiWorkspaceRegexMessagePipeline;

  await Api.createRegexRule('dream', {
    name: '冻结保护', pattern: 'OLD', flags: 'g', replacement: 'NEW', enabled: true
  });

  const frozenMsg = Object.freeze({
    id: 'frozen_1',
    role: 'assistant',
    content: 'OLD text',
    createdAt: 6000
  });
  const pres = await Pipe.prepareMessagePresentation({
    scope: 'dream',
    conversationId: 'story_frozen',
    message: frozenMsg
  });

  assert.equal(pres.status, 'ready');
  assert.equal(pres.displayContent, 'NEW text');
  assert.equal(pres.rawContent, 'OLD text');
  assert.equal(frozenMsg.content, 'OLD text');
  assert.equal(Object.isFrozen(pres), true);
  assert.equal(Object.isFrozen(pres.regexResult), true);
});

test('07. 同一消息反复执行展示管线始终从原始文本重新计算，不会叠加错乱', async () => {
  const { sandbox } = createTestHarness();
  const Api = sandbox.AiWorkspaceRegex;
  const Pipe = sandbox.AiWorkspaceRegexMessagePipeline;

  await Api.createRegexRule('zhiyu', {
    name: '前后加括号', pattern: '(核心词)', flags: 'g', replacement: '[$1]', enabled: true
  });

  const rawMsg = { id: 'repeat_1', role: 'assistant', content: '这是核心词。', createdAt: 7000 };
  const p1 = await Pipe.prepareMessagePresentation({ scope: 'zhiyu', conversationId: 'c_rep', message: rawMsg });
  const p2 = await Pipe.reprepareMessagePresentation({ scope: 'zhiyu', conversationId: 'c_rep', message: rawMsg });
  const p3 = await Pipe.prepareMessagePresentation({ scope: 'zhiyu', conversationId: 'c_rep', message: rawMsg });

  assert.equal(p1.displayContent, '这是[核心词]。');
  assert.equal(p2.displayContent, '这是[核心词]。');
  assert.equal(p3.displayContent, '这是[核心词]。');
  assert.notEqual(p3.displayContent, '这是[[[核心词]]]。');
  assert.equal(rawMsg.content, '这是核心词。');
});

test('08. 修改规则后旧展示自动失效且仅影响可执行变更（仅改 userVisible 不误失效）', async () => {
  const { sandbox } = createTestHarness();
  const Api = sandbox.AiWorkspaceRegex;
  const Pipe = sandbox.AiWorkspaceRegexMessagePipeline;

  const rule = await Api.createRegexRule('zhiyu', {
    name: '替换1', pattern: 'foo', flags: 'g', replacement: 'V1', enabled: true, userVisible: true
  });

  const rawMsg = { id: 'm_upd', role: 'assistant', content: 'foo', createdAt: 8000 };
  const p1 = await Pipe.prepareMessagePresentation({ scope: 'zhiyu', conversationId: 'c_upd', message: rawMsg });
  assert.equal(p1.displayContent, 'V1');
  assert.equal(Pipe.isPresentationStale(p1), false);

  // 仅修改 userVisible 不影响正则是语义执行：不应导致 stale
  const epochBeforeVis = Pipe.getScopeRuleEpoch('zhiyu');
  await Api.setRegexRuleVisibility('zhiyu', rule.id, false);
  assert.equal(Pipe.getScopeRuleEpoch('zhiyu'), epochBeforeVis);
  assert.equal(Pipe.isPresentationStale(p1), false);

  // 修改 replacement：epoch 递进、旧展示 stale=true、重跑从 rawMsg 得到 V2
  await Api.updateRegexRule('zhiyu', rule.id, { replacement: 'V2' });
  assert.equal(Pipe.getScopeRuleEpoch('zhiyu') > epochBeforeVis, true);
  assert.equal(Pipe.isPresentationStale(p1), true);
  assert.equal(Pipe.isPresentationValid(p1), false);

  const p2 = await Pipe.reprepareMessagePresentation({ scope: 'zhiyu', conversationId: 'c_upd', message: rawMsg });
  assert.equal(p2.displayContent, 'V2');
  assert.equal(Pipe.isPresentationStale(p2), false);
});

test('09. 禁用规则后重新生成恢复原始展示', async () => {
  const { sandbox } = createTestHarness();
  const Api = sandbox.AiWorkspaceRegex;
  const Pipe = sandbox.AiWorkspaceRegexMessagePipeline;

  const rule = await Api.createRegexRule('dream', {
    name: '替换', pattern: 'abc', flags: 'g', replacement: 'XYZ', enabled: true
  });
  const rawMsg = { id: 'm_dis', role: 'assistant', content: 'abc', createdAt: 9000 };

  const p1 = await Pipe.prepareMessagePresentation({ scope: 'dream', conversationId: 's_dis', message: rawMsg });
  assert.equal(p1.displayContent, 'XYZ');

  await Api.setRegexRuleEnabled('dream', rule.id, false);
  assert.equal(Pipe.isPresentationStale(p1), true);

  const p2 = await Pipe.prepareMessagePresentation({ scope: 'dream', conversationId: 's_dis', message: rawMsg });
  assert.equal(p2.displayContent, 'abc');
  assert.equal(p2.changed, false);
  assert.equal(p2.status, 'ready');
});

test('10. 删除规则后旧展示失效且重新执行不再应用该规则', async () => {
  const { sandbox } = createTestHarness();
  const Api = sandbox.AiWorkspaceRegex;
  const Pipe = sandbox.AiWorkspaceRegexMessagePipeline;

  const rule = await Api.createRegexRule('zhiyu', {
    name: '待删规则', pattern: 'hello', flags: 'g', replacement: 'HI', enabled: true
  });
  const rawMsg = { id: 'm_del_r', role: 'assistant', content: 'hello world', createdAt: 10000 };
  const p1 = await Pipe.prepareMessagePresentation({ scope: 'zhiyu', conversationId: 'c_delr', message: rawMsg });
  assert.equal(p1.displayContent, 'HI world');

  await Api.deleteRegexRule('zhiyu', rule.id);
  assert.equal(Pipe.isPresentationStale(p1), true);

  const p2 = await Pipe.prepareMessagePresentation({ scope: 'zhiyu', conversationId: 'c_delr', message: rawMsg });
  assert.equal(p2.displayContent, 'hello world');
});

test('11. 单条规则失效/报错时触发 partial_success 降级并继续后续规则，不中断消息展示', async () => {
  const { sandbox } = createTestHarness();
  const Api = sandbox.AiWorkspaceRegex;
  const Pipe = sandbox.AiWorkspaceRegexMessagePipeline;

  const bad = await Api.createRegexRule('zhiyu', {
    name: '超限规则', pattern: '(.+)', flags: 'g', replacement: '$1'.repeat(200), enabled: true
  });
  // 让前一条构造无效正则直接进引擎异常分支
  const rawRec = await sandbox.db.config.get('aiw_regex_rule_' + bad.id);
  rawRec.value.pattern = '(unclosed[';
  await sandbox.db.config.put(rawRec);

  await Api.createRegexRule('zhiyu', {
    name: '正常后续规则', pattern: 'world', flags: 'g', replacement: 'EARTH', enabled: true
  });

  const rawMsg = { id: 'm_partial', role: 'assistant', content: 'hello world', createdAt: 11000 };
  const pres = await Pipe.prepareMessagePresentation({
    scope: 'zhiyu',
    conversationId: 'c_part',
    message: rawMsg
  });

  assert.equal(pres.status, 'ready');
  assert.equal(pres.regexResult.status, 'partial_success');
  assert.equal(pres.regexResult.failedRules, 1);
  assert.equal(pres.regexResult.matchedRules, 1);
  assert.equal(pres.displayContent, 'hello EARTH');
  assert.equal(pres.rawContent, 'hello world');
});

test('12. 整体超时或超出限额时安全回退为原始消息文本', async () => {
  const { sandbox, workerStats } = createTestHarness();
  const Api = sandbox.AiWorkspaceRegex;
  const Pipe = sandbox.AiWorkspaceRegexMessagePipeline;

  await Api.createRegexRule('zhiyu', {
    name: '阻塞模拟规则', pattern: 'TIMEOUT_TRIGGER', flags: 'g', replacement: 'DONE', enabled: true
  });
  workerStats.hangOnPattern = 'TIMEOUT_TRIGGER';

  const rawMsg = { id: 'm_to', role: 'assistant', content: 'TIMEOUT_TRIGGER 原文保底', createdAt: 12000 };
  const presTimeout = await Pipe.prepareMessagePresentation({
    scope: 'zhiyu',
    conversationId: 'c_to',
    message: rawMsg,
    limits: { ruleTimeoutMs: 120, taskTimeoutMs: 55 }
  });

  assert.equal(presTimeout.status, 'fallback');
  assert.equal(presTimeout.isFallback, true);
  assert.equal(presTimeout.displayContent, rawMsg.content);
  assert.equal(presTimeout.rawContent, rawMsg.content);
  assert.equal(workerStats.activeWorkers.size, 0);

  // 测试 over_limit 回退
  workerStats.hangOnPattern = null;
  const overMsg = { id: 'm_over', role: 'assistant', content: 'A'.repeat(250), createdAt: 12001 };
  const presOver = await Pipe.prepareMessagePresentation({
    scope: 'zhiyu',
    conversationId: 'c_to',
    message: overMsg,
    limits: { maxInputLen: 100 }
  });
  assert.equal(presOver.status, 'fallback');
  assert.equal(presOver.isFallback, true);
  assert.equal(presOver.displayContent, overMsg.content);
  assert.equal(presOver.regexResult.status, 'over_limit');
});

test('13. 公共执行引擎未加载或不可用时管线安全降级为原始文本', async () => {
  const { sandbox } = createTestHarness({ omitEngine: true });
  const Pipe = sandbox.AiWorkspaceRegexMessagePipeline;
  const rawMsg = { id: 'm_noeng', role: 'assistant', content: '无引擎回退测试', createdAt: 13000 };

  const pres = await Pipe.prepareMessagePresentation({
    scope: 'dream',
    conversationId: 's_noeng',
    message: rawMsg
  });

  assert.equal(pres.status, 'fallback');
  assert.equal(pres.isFallback, true);
  assert.equal(pres.fallbackReason, 'ENGINE_UNAVAILABLE');
  assert.equal(pres.displayContent, '无引擎回退测试');
  assert.equal(pres.rawContent, '无引擎回退测试');
});

test('14. Web Worker 不可用时安全回退原文且绝不在主线程跑正则', async () => {
  const { sandbox } = createTestHarness({ disableWorker: true });
  const Api = sandbox.AiWorkspaceRegex;
  const Pipe = sandbox.AiWorkspaceRegexMessagePipeline;

  await Api.createRegexRule('zhiyu', {
    name: '规则', pattern: 'a', flags: 'g', replacement: 'b', enabled: true
  });

  const rawMsg = { id: 'm_nowkr', role: 'assistant', content: 'aaa', createdAt: 14000 };
  const pres = await Pipe.prepareMessagePresentation({
    scope: 'zhiyu',
    conversationId: 'c_nowkr',
    message: rawMsg
  });

  assert.equal(pres.status, 'fallback');
  assert.equal(pres.isFallback, true);
  assert.equal(pres.regexResult.status, 'worker_unavailable');
  assert.equal(pres.displayContent, 'aaa');
});

test('15. 缺失或非法 scope 显式失败（拒绝回退默认或猜测作用域）', async () => {
  const { sandbox } = createTestHarness();
  const Pipe = sandbox.AiWorkspaceRegexMessagePipeline;

  const pMissing = await Pipe.prepareMessagePresentation({
    conversationId: 'c_bad',
    message: { id: 'm1', role: 'assistant', content: 'dream zhiyu' }
  });
  assert.equal(pMissing.status, 'invalid_scope');
  assert.equal(pMissing.scope, null);
  assert.equal(pMissing.isFallback, true);
  assert.equal(pMissing.error.code, 'INVALID_SCOPE');

  const pUnknown = await Pipe.prepareMessagePresentation({
    scope: 'global',
    conversationId: 'c_bad',
    message: { id: 'm1', role: 'assistant', content: 'hello' }
  });
  assert.equal(pUnknown.status, 'invalid_scope');
  assert.equal(pUnknown.displayContent, 'hello');

  assert.equal(Pipe.adaptMessageInput('unknown', { id: 'x', content: 'y' }).supported, false);
  assert.equal(Pipe.adaptMessageInput('unknown', { id: 'x', content: 'y' }).skipCode, 'INVALID_SCOPE');
});

test('16. 知屿与织梦同 messageId 独立适配且规则严格隔离', async () => {
  const { sandbox } = createTestHarness();
  const Api = sandbox.AiWorkspaceRegex;
  const Pipe = sandbox.AiWorkspaceRegexMessagePipeline;

  await Api.createRegexRule('zhiyu', {
    name: '知屿标签', pattern: '\\[tag\\]', flags: 'g', replacement: '【知屿】', enabled: true
  });
  await Api.createRegexRule('dream', {
    name: '织梦标签', pattern: '\\[tag\\]', flags: 'g', replacement: '《织梦》', enabled: true
  });

  const zMsg = { id: 'shared_msg_id', chatId: 'conv_A', role: 'assistant', content: '测试[tag]', createdAt: 16001 };
  const dMsg = { id: 'shared_msg_id', storyId: 'conv_A', role: 'assistant', content: '测试[tag]', createdAt: 16002 };

  const adaptedZ = Pipe.adaptZhiyuMessage(zMsg);
  const adaptedD = Pipe.adaptDreamMessage(dMsg);
  assert.equal(adaptedZ.scope, 'zhiyu');
  assert.equal(adaptedZ.conversationId, 'conv_A');
  assert.equal(adaptedD.scope, 'dream');
  assert.equal(adaptedD.conversationId, 'conv_A');

  const [pz, pd] = await Promise.all([
    Pipe.prepareMessagePresentation({ scope: 'zhiyu', conversationId: 'conv_A', message: zMsg }),
    Pipe.prepareMessagePresentation({ scope: 'dream', conversationId: 'conv_A', message: dMsg })
  ]);

  assert.equal(pz.displayContent, '测试【知屿】');
  assert.equal(pd.displayContent, '测试《织梦》');
  assert.equal(Pipe.getLatestPresentation({ scope: 'zhiyu', conversationId: 'conv_A', messageId: 'shared_msg_id' }).displayContent, '测试【知屿】');
  assert.equal(Pipe.getLatestPresentation({ scope: 'dream', conversationId: 'conv_A', messageId: 'shared_msg_id' }).displayContent, '测试《织梦》');
});

test('17. 同一作用域下不同会话相同 messageId 互不干扰', async () => {
  const { sandbox } = createTestHarness();
  const Api = sandbox.AiWorkspaceRegex;
  const Pipe = sandbox.AiWorkspaceRegexMessagePipeline;

  await Api.createRegexRule('zhiyu', {
    name: '回显', pattern: 'SRC', flags: 'g', replacement: 'DST', enabled: true
  });

  const p1 = await Pipe.prepareMessagePresentation({
    scope: 'zhiyu',
    conversationId: 'chat_alpha',
    message: { id: 'msg_same', role: 'assistant', content: 'SRC-alpha' }
  });
  const p2 = await Pipe.prepareMessagePresentation({
    scope: 'zhiyu',
    conversationId: 'chat_beta',
    message: { id: 'msg_same', role: 'assistant', content: 'SRC-beta' }
  });

  assert.equal(p1.displayContent, 'DST-alpha');
  assert.equal(p2.displayContent, 'DST-beta');

  Pipe.cancelConversationPresentations('zhiyu', 'chat_alpha');
  assert.equal(Pipe.getLatestPresentation({ scope: 'zhiyu', conversationId: 'chat_alpha', messageId: 'msg_same' }), null);
  assert.equal(Pipe.getLatestPresentation({ scope: 'zhiyu', conversationId: 'chat_beta', messageId: 'msg_same' }).displayContent, 'DST-beta');
});

test('18. 同一消息短时间连续多次触发时仅最新任务有效，慢速旧任务结果被丢弃', async () => {
  const { sandbox, workerStats } = createTestHarness();
  const Api = sandbox.AiWorkspaceRegex;
  const Pipe = sandbox.AiWorkspaceRegexMessagePipeline;

  await Api.createRegexRule('zhiyu', {
    name: '前缀', pattern: '^', flags: 'g', replacement: 'OK:', enabled: true
  });

  workerStats.delayByInputMatch = (msg) => {
    if (msg.input && msg.input.includes('FIRST_SLOW')) return 90;
    if (msg.input && msg.input.includes('SECOND_FAST')) return 10;
    return 0;
  };

  const firstPromise = Pipe.prepareMessagePresentation({
    scope: 'zhiyu',
    conversationId: 'c_race',
    message: { id: 'msg_race', role: 'assistant', content: 'FIRST_SLOW', createdAt: 18001 }
  });

  // 立即再次触发同一消息更新请求
  const secondPromise = Pipe.prepareMessagePresentation({
    scope: 'zhiyu',
    conversationId: 'c_race',
    message: { id: 'msg_race', role: 'assistant', content: 'SECOND_FAST', createdAt: 18001, editedAt: 18002 }
  });

  const [firstRes, secondRes] = await Promise.all([firstPromise, secondPromise]);
  await sleep(110);

  assert.equal(firstRes.stale, true);
  assert.equal(firstRes.status, 'stale');
  assert.equal(secondRes.status, 'ready');
  assert.equal(secondRes.displayContent, 'OK:SECOND_FAST');

  const stored = Pipe.getLatestPresentation({ scope: 'zhiyu', conversationId: 'c_race', messageId: 'msg_race' });
  assert.equal(stored.displayContent, 'OK:SECOND_FAST');
});

test('19. 消息编辑后旧任务结果被丢弃，新任务基于编辑后正文生成展示结果', async () => {
  const { sandbox, workerStats } = createTestHarness();
  const Api = sandbox.AiWorkspaceRegex;
  const Pipe = sandbox.AiWorkspaceRegexMessagePipeline;

  await Api.createRegexRule('dream', {
    name: '加星', pattern: '(\\S+)', flags: 'g', replacement: '★$1', enabled: true
  });

  workerStats.delayByInputMatch = (msg) => (msg.input === '编辑前' ? 80 : 10);

  const editedMsg = { id: 'm_edit', role: 'assistant', content: '编辑前', createdAt: 19000 };
  const oldTask = Pipe.prepareMessagePresentation({
    scope: 'dream',
    conversationId: 's_edit',
    message: editedMsg
  });

  // 模拟用户保存编辑并使旧展示失效
  const nextMsg = { id: 'm_edit', role: 'assistant', content: '编辑后', createdAt: 19000, editedAt: 19500 };
  Pipe.invalidateMessagePresentation({
    scope: 'dream',
    conversationId: 's_edit',
    messageId: 'm_edit',
    nextRevision: 'rev_edited_2'
  });

  const newTask = Pipe.prepareMessagePresentation({
    scope: 'dream',
    conversationId: 's_edit',
    message: nextMsg,
    messageRevision: 'rev_edited_2'
  });

  const [oldRes, newRes] = await Promise.all([oldTask, newTask]);
  await sleep(95);

  assert.equal(oldRes.stale, true);
  assert.equal(newRes.status, 'ready');
  assert.equal(newRes.displayContent, '★编辑后');
  assert.equal(Pipe.getLatestPresentation({ scope: 'dream', conversationId: 's_edit', messageId: 'm_edit' }).displayContent, '★编辑后');
});

test('20. 消息重新生成后旧任务与延迟旧结果不会回写覆盖新消息展示', async () => {
  const { sandbox, workerStats } = createTestHarness();
  const Api = sandbox.AiWorkspaceRegex;
  const Pipe = sandbox.AiWorkspaceRegexMessagePipeline;

  await Api.createRegexRule('zhiyu', {
    name: '替换', pattern: 'VER', flags: 'g', replacement: '渲染', enabled: true
  });

  workerStats.delayByInputMatch = (msg) => (msg.input.includes('FIRST_GEN') ? 75 : 5);

  const regenOld = Pipe.prepareMessagePresentation({
    scope: 'zhiyu',
    conversationId: 'c_regen',
    message: { id: 'ai_slot_1', role: 'assistant', content: 'VER_FIRST_GEN', createdAt: 20001 }
  });

  const regenNew = Pipe.prepareMessagePresentation({
    scope: 'zhiyu',
    conversationId: 'c_regen',
    message: { id: 'ai_slot_1', role: 'assistant', content: 'VER_SECOND_GEN', createdAt: 20050 }
  });

  const [rOld, rNew] = await Promise.all([regenOld, regenNew]);
  await sleep(90);

  assert.equal(rOld.stale, true);
  assert.equal(rNew.displayContent, '渲染_SECOND_GEN');
  assert.equal(Pipe.getLatestPresentation({ scope: 'zhiyu', conversationId: 'c_regen', messageId: 'ai_slot_1' }).displayContent, '渲染_SECOND_GEN');
});

test('21. 消息删除后取消相关任务且延迟完成结果不会重新复活展示槽位', async () => {
  const { sandbox, workerStats } = createTestHarness();
  const Api = sandbox.AiWorkspaceRegex;
  const Pipe = sandbox.AiWorkspaceRegexMessagePipeline;

  await Api.createRegexRule('zhiyu', {
    name: '延迟测试', pattern: 'ALIVE', flags: 'g', replacement: 'BEAUTIFIED', enabled: true
  });
  workerStats.messageDelayMs = 65;

  const pDel = Pipe.prepareMessagePresentation({
    scope: 'zhiyu',
    conversationId: 'c_delm',
    message: { id: 'msg_to_delete', role: 'assistant', content: 'ALIVE', createdAt: 21000 }
  });

  const didInvalidate = Pipe.invalidateMessagePresentation({
    scope: 'zhiyu',
    conversationId: 'c_delm',
    messageId: 'msg_to_delete',
    deleted: true
  });
  assert.equal(didInvalidate, true);

  const settled = await pDel;
  await sleep(80);

  assert.equal(settled.status, 'cancelled');
  assert.equal(settled.stale, true);
  assert.equal(Pipe.getLatestPresentation({ scope: 'zhiyu', conversationId: 'c_delm', messageId: 'msg_to_delete' }), null);
});

test('22. 会话切换或上下文销毁后在途任务被取消且旧结果不串扰新上下文', async () => {
  const { sandbox, workerStats } = createTestHarness();
  const Api = sandbox.AiWorkspaceRegex;
  const Pipe = sandbox.AiWorkspaceRegexMessagePipeline;

  await Api.createRegexRule('dream', {
    name: '标记', pattern: 'MSG', flags: 'g', replacement: 'READY_MSG', enabled: true
  });
  workerStats.messageDelayMs = 60;

  const ctxA = 'dream_view_ctx_A';
  const ctxB = 'dream_view_ctx_B';

  const oldCtxTask = Pipe.prepareMessagePresentation({
    scope: 'dream',
    contextId: ctxA,
    conversationId: 'story_A',
    message: { id: 'm1', role: 'assistant', content: 'MSG_A', createdAt: 22000 }
  });

  // 销毁旧上下文 A 并切换至新上下文 B
  const cancelledCount = Pipe.disposeMessagePresentationContext(ctxA);
  assert.equal(cancelledCount, 1);

  const newCtxTask = Pipe.prepareMessagePresentation({
    scope: 'dream',
    contextId: ctxB,
    conversationId: 'story_B',
    message: { id: 'm1', role: 'assistant', content: 'MSG_B', createdAt: 22005 }
  });

  const [resA, resB] = await Promise.all([oldCtxTask, newCtxTask]);
  assert.equal(resA.status, 'cancelled');
  assert.equal(resA.stale, true);
  assert.equal(resB.status, 'ready');
  assert.equal(resB.displayContent, 'READY_MSG_B');
  assert.equal(Pipe.getLatestPresentation({ scope: 'dream', contextId: ctxA, conversationId: 'story_A', messageId: 'm1' }), null);
  assert.equal(Pipe.getLatestPresentation({ scope: 'dream', contextId: ctxB, conversationId: 'story_B', messageId: 'm1' }).displayContent, 'READY_MSG_B');
});

test('23. 规则变更（增删改启停排序导入批量删）仅使同 scope 展示失效，另一业务不受影响', async () => {
  const { sandbox } = createTestHarness();
  const Api = sandbox.AiWorkspaceRegex;
  const Transfer = sandbox.AiWorkspaceRegexTransfer;
  const Pipe = sandbox.AiWorkspaceRegexMessagePipeline;

  const zr1 = await Api.createRegexRule('zhiyu', { name: 'Z1', pattern: 'z', flags: 'g', replacement: 'Z', enabled: true });
  const zr2 = await Api.createRegexRule('zhiyu', { name: 'Z2', pattern: 'y', flags: 'g', replacement: 'Y', enabled: true });
  await Api.createRegexRule('dream', { name: 'D1', pattern: 'd', flags: 'g', replacement: 'D', enabled: true });

  const pZ = await Pipe.prepareMessagePresentation({ scope: 'zhiyu', conversationId: 'c1', message: { id: 'm1', content: 'zy' } });
  const pD = await Pipe.prepareMessagePresentation({ scope: 'dream', conversationId: 's1', message: { id: 'm1', content: 'd' } });
  const dreamEpoch0 = Pipe.getScopeRuleEpoch('dream');

  // 1) 知屿规则重排仅使知屿展示失效，织梦保持有效
  await Api.reorderRegexRules('zhiyu', [zr2.id, zr1.id]);
  assert.equal(Pipe.isPresentationStale(pZ), true);
  assert.equal(Pipe.isPresentationStale(pD), false);
  assert.equal(Pipe.getScopeRuleEpoch('dream'), dreamEpoch0);

  // 2) 通过导入模块导入知屿规则同样应触发知屿 epoch 变化而不影响织梦
  const pZ2 = await Pipe.prepareMessagePresentation({ scope: 'zhiyu', conversationId: 'c1', message: { id: 'm1', content: 'zy' } });
  assert.equal(Pipe.isPresentationStale(pZ2), false);

  const exportRes = Transfer.buildRegexExportPayload('zhiyu', [
    { id: 'imp_1', scope: 'zhiyu', name: '导入新规则', pattern: 'Z', flags: 'g', replacement: 'ZZ', enabled: true, toolOptions: {} }
  ]);
  const parsedObj = Transfer.parseRegexImportText(exportRes.jsonText);
  const validated = Transfer.validateRegexImportPayload(parsedObj.payload);
  assert.equal(validated.ok, true);
  const analysis = await Transfer.detectRegexImportConflicts('zhiyu', validated);
  // 2a) 默认导入停用规则不误伤在用展示
  const execPlanDisabled = Transfer.buildRegexImportPlan('zhiyu', analysis);
  await Transfer.commitRegexImportPlan('zhiyu', execPlanDisabled);
  assert.equal(Pipe.isPresentationStale(pZ2), false);

  // 2b) 勾选保留启用状态导入规则后仅使知屿展示失效，织梦仍有效
  const analysis2 = await Transfer.detectRegexImportConflicts('zhiyu', validated);
  const execPlanEnabled = Transfer.buildRegexImportPlan('zhiyu', analysis2, { preserveEnabled: true });
  await Transfer.commitRegexImportPlan('zhiyu', execPlanEnabled);

  assert.equal(Pipe.isPresentationStale(pZ2), true);
  assert.equal(Pipe.isPresentationStale(pD), false);
  assert.equal(Pipe.getScopeRuleEpoch('dream'), dreamEpoch0);
});

test('24. 非文本消息与流式未完成消息安全跳过，不会强转 [object Object]', async () => {
  const { sandbox } = createTestHarness();
  const Pipe = sandbox.AiWorkspaceRegexMessagePipeline;

  const imgPres = await Pipe.prepareMessagePresentation({
    scope: 'zhiyu',
    conversationId: 'c_skip',
    message: { id: 'img_1', role: 'user', messageType: 'image', content: 'https://img.example/a.png' }
  });
  assert.equal(imgPres.status, 'skipped');
  assert.equal(imgPres.fallbackReason, 'UNSUPPORTED_MESSAGE_TYPE');

  const objContentPres = await Pipe.prepareMessagePresentation({
    scope: 'dream',
    conversationId: 's_skip',
    message: { id: 'bin_1', role: 'assistant', content: { bytes: [1, 2, 3] } }
  });
  assert.equal(objContentPres.status, 'skipped');
  assert.equal(objContentPres.displayContent.includes('[object Object]'), false);

  const streamingPres = await Pipe.prepareMessagePresentation({
    scope: 'zhiyu',
    conversationId: 'c_skip',
    message: { id: 'stream_1', role: 'assistant', content: '流式输出中...', streaming: true }
  });
  assert.equal(streamingPres.status, 'skipped');
  assert.equal(streamingPres.fallbackReason, 'STREAMING_DEFERRED');
  assert.equal(streamingPres.displayContent, '流式输出中...');
});

test('25. 含 HTML/CSS/Script 片段的展示文本标记为 untrusted 且不触发任何 DOM 写入或脚本执行', async () => {
  const { sandbox, doc } = createTestHarness();
  const Api = sandbox.AiWorkspaceRegex;
  const Pipe = sandbox.AiWorkspaceRegexMessagePipeline;

  let innerHtmlWrites = 0;
  doc._onInnerHtmlWrite = () => { innerHtmlWrites += 1; };
  sandbox.__xssExecuted = false;

  await Api.createRegexRule('zhiyu', {
    name: '包裹卡片',
    pattern: '(.*)',
    flags: 's',
    replacement: '<div class="card"><style>.card{color:red}</style><img src=x onerror="__xssExecuted=true"><script>__xssExecuted=true</script>$1</div>',
    enabled: true
  });

  const pres = await Pipe.prepareMessagePresentation({
    scope: 'zhiyu',
    conversationId: 'c_xss',
    message: { id: 'm_xss', role: 'assistant', content: '正文' }
  });

  assert.equal(pres.status, 'ready');
  assert.equal(pres.contentTrust, 'untrusted');
  assert.equal(pres.displayContent.includes('<script>'), true);
  assert.equal(innerHtmlWrites, 0);
  assert.equal(sandbox.__xssExecuted, false);
  assert.equal(pres.rawContent, '正文');
});

test('26. 展示结果绝不回写进知屿或织梦对话数据库存储', async () => {
  const { sandbox } = createTestHarness();
  const Api = sandbox.AiWorkspaceRegex;
  const S = sandbox.AiWorkspaceStorage;
  const Pipe = sandbox.AiWorkspaceRegexMessagePipeline;

  await Api.createRegexRule('zhiyu', { name: 'Z改写', pattern: '原始', flags: 'g', replacement: '美化', enabled: true });
  await Api.createRegexRule('dream', { name: 'D改写', pattern: '故事', flags: 'g', replacement: '传奇', enabled: true });

  const zChat = await S.createChat('知屿防污染验证');
  zChat.messages = [{ id: 'z_db_1', role: 'assistant', content: '这是原始文本', createdAt: 26001 }];
  await S.saveChat(zChat);

  const dStory = await S.saveDreamStory({
    id: 'story_db_1',
    storyTitle: '织梦防污染验证',
    messages: [{ id: 'd_db_1', role: 'assistant', content: '这是故事原文', createdAt: 26002 }]
  });

  const zp = await Pipe.prepareMessagePresentation({ scope: 'zhiyu', conversationId: zChat.id, message: zChat.messages[0] });
  const dp = await Pipe.prepareMessagePresentation({ scope: 'dream', conversationId: dStory.id, message: dStory.messages[0] });

  assert.equal(zp.displayContent, '这是美化文本');
  assert.equal(dp.displayContent, '这是传奇原文');

  const storedChat = await S.getChat(zChat.id);
  const storedStory = await S.getDreamStory(dStory.id);
  assert.equal(storedChat.messages[0].content, '这是原始文本');
  assert.equal(storedChat.messages[0].displayContent, undefined);
  assert.equal(storedStory.messages[0].content, '这是故事原文');
  assert.equal(storedStory.messages[0].displayContent, undefined);
});

test('27. 展示结果绝不进入记忆提取输入（记忆源始终使用原始消息）', async () => {
  const { sandbox } = createTestHarness();
  const Api = sandbox.AiWorkspaceRegex;
  const S = sandbox.AiWorkspaceStorage;
  const Pipe = sandbox.AiWorkspaceRegexMessagePipeline;

  await Api.createRegexRule('zhiyu', {
    name: '删除关键词测试记忆保真',
    pattern: '关键记忆事实：喜欢猫',
    flags: 'g',
    replacement: '【已遮罩展示】',
    enabled: true
  });

  const chat = await S.createChat('记忆源测试');
  const rawTurnMsg = { id: 'm_mem', role: 'assistant', content: '关键记忆事实：喜欢猫。', createdAt: 27000 };
  chat.messages = [rawTurnMsg];
  await S.saveChat(chat);

  const pres = await Pipe.prepareMessagePresentation({
    scope: 'zhiyu',
    conversationId: chat.id,
    message: chat.messages[0]
  });
  assert.equal(pres.displayContent, '【已遮罩展示】。');

  // 验证从存储或消息体抽取记忆时的原文依旧完整保留事实
  const reloaded = await S.getChat(chat.id);
  assert.equal(reloaded.messages[0].content.includes('关键记忆事实：喜欢猫'), true);
  assert.equal(pres.rawContent.includes('关键记忆事实：喜欢猫'), true);
});

test('28. 展示结果绝不进入 AI 上下文拼装（AI().composeMessages 仅读原始 content）', async () => {
  const { sandbox } = createTestHarness();
  const Api = sandbox.AiWorkspaceRegex;
  const AI = sandbox.AiWorkspaceAI;
  const Pipe = sandbox.AiWorkspaceRegexMessagePipeline;

  await Api.createRegexRule('zhiyu', {
    name: 'HTML卡片改写',
    pattern: '(.*)',
    flags: 's',
    replacement: '<div>DISPLAY_ONLY_NEVER_SEND_TO_AI</div>',
    enabled: true
  });

  const history = [
    { id: 'h1', role: 'user', content: '我叫林晓' },
    { id: 'h2', role: 'assistant', content: '记住了，林晓，你的暗号是9527。' }
  ];

  const pres = await Pipe.prepareMessagePresentation({
    scope: 'zhiyu',
    conversationId: 'c_ai_ctx',
    message: history[1]
  });
  assert.equal(pres.displayContent, '<div>DISPLAY_ONLY_NEVER_SEND_TO_AI</div>');

  const promptMessages = AI.composeMessages({
    historyMessages: history,
    userContent: '我的暗号是多少？'
  });
  const combined = promptMessages.map((m) => m.content).join('\n');
  assert.equal(combined.includes('暗号是9527'), true);
  assert.equal(combined.includes('DISPLAY_ONLY_NEVER_SEND_TO_AI'), false);
});

test('29. 任务取消与上下文销毁后无残留活跃任务、无泄漏 Worker 且临时槽位严格有界', async () => {
  const { sandbox, workerStats } = createTestHarness();
  const Api = sandbox.AiWorkspaceRegex;
  const Pipe = sandbox.AiWorkspaceRegexMessagePipeline;

  await Api.createRegexRule('zhiyu', {
    name: '普通规则', pattern: 'X', flags: 'g', replacement: 'Y', enabled: true
  });

  // 触发 220 条消息验证 MAX_EPHEMERAL_SLOTS=200 有界释放，不无限制增长
  for (let i = 0; i < 220; i++) {
    await Pipe.prepareMessagePresentation({
      scope: 'zhiyu',
      conversationId: 'c_bound',
      message: { id: 'm_' + i, role: 'assistant', content: 'X' + i }
    });
  }
  const snapMid = Pipe.getRuntimeStateSnapshot();
  assert.equal(snapMid.ephemeralSlotCount <= 200, true);
  assert.equal(snapMid.pendingTaskCount, 0);

  // 启动挂起任务后主动取消 + 销毁上下文
  workerStats.messageDelayMs = 80;
  const pCancel = Pipe.prepareMessagePresentation({
    scope: 'zhiyu',
    contextId: 'ctx_clean',
    conversationId: 'c_clean',
    message: { id: 'm_cancel', role: 'assistant', content: 'X' },
    requestId: 'req_manual_cancel'
  });
  assert.equal(Pipe.getRuntimeStateSnapshot().pendingTaskCount, 1);

  assert.equal(Pipe.cancelMessagePresentation('req_manual_cancel'), true);
  const cancelRes = await pCancel;
  assert.equal(cancelRes.status, 'cancelled');

  Pipe.disposeMessagePresentationContext('ctx_clean');
  const snapEnd = Pipe.getRuntimeStateSnapshot();
  assert.equal(snapEnd.pendingTaskCount, 0);
  assert.equal(snapEnd.activeCompositeKeys, 0);
  assert.equal(workerStats.activeWorkers.size, 0);
});

test('30. 回归验证：1~10.1 阶段管理页面与无管线脚本降级加载均正常无冲突', async () => {
  // 30A: 完整加载时管理界面正常打开编辑与切换，且存储键未增改
  const fullEnv = createTestHarness();
  const root = fullEnv.doc.createElement('div');
  fullEnv.doc.body.appendChild(root);

  fullEnv.sandbox.mountRegexManagementPage(root, 'zhiyu');
  await sleep(20);
  const createBtn = root.querySelector('#aiw-regex-new-btn-zhiyu');
  assert.ok(createBtn);
  createBtn.click();
  await sleep(15);
  const modal = fullEnv.doc.querySelector('.aiw-regex-editor-modal');
  assert.ok(modal, '新建正则弹窗应正常打开');

  // 验证存储协议键未额外新增展示持久化字段
  await fullEnv.sandbox.AiWorkspaceRegex.createRegexRule('zhiyu', {
    name: '回归规则', pattern: 'hi', flags: 'g', replacement: 'hello', enabled: true
  });
  const storedIds = fullEnv.configStore.get('aiw_regex_rule_ids_zhiyu');
  assert.equal(storedIds.length, 1);

  // 30B: 未加载 ai-workspace-regex-message-pipeline.js 时，既有管理界面与引擎均不受影响
  const legacyEnv = createTestHarness({ omitPipeline: true });
  assert.equal(legacyEnv.sandbox.AiWorkspaceRegexMessagePipeline, undefined);
  assert.equal(typeof legacyEnv.sandbox.AiWorkspaceRegexEngine.executeRegexPipeline, 'function');
  const engRes = await legacyEnv.sandbox.AiWorkspaceRegexEngine.executeRegexPipeline({
    scope: 'dream',
    input: 'plain'
  });
  assert.equal(engRes.status, 'no_rules');
  assert.equal(engRes.output, 'plain');
});

// ============================================================
// 执行全部测试
// ============================================================
async function runAll() {
  let passed = 0;
  for (const t of tests) {
    try {
      await t.fn();
      console.log(`PASS: ${t.name}`);
      passed += 1;
    } catch (err) {
      console.error(`FAIL: ${t.name}`);
      console.error(err && err.stack ? err.stack : err);
      process.exitCode = 1;
    }
  }
  console.log(`\nTotal: ${passed}/${tests.length} passed`);
  if (passed !== tests.length) process.exit(1);
}

runAll();
