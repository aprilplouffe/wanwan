// tests/ai-workspace-regex-engine.test.mjs
// 知屿 / 织梦正则系统 第十阶段（10.1）公共执行引擎自动化测试 + 1~9 阶段回归验证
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

// ============================================================
// 1. MiniDOM（轻量浏览器 DOM 模拟，用于回归 1~9 阶段真实挂载交互）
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
    let s = sel.trim();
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
// 2. 构建独立测试 Sandbox（挂载真实项目源码与真实 Worker 文件）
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
    hangOnPattern: null,
    hangSignalOnStart: null,
    crashOnPattern: null,
    sendLateMessageAfterTerminate: false
  };

  // 基于真实 ai-workspace-regex-worker.js 源码构建隔离 Worker 模拟器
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
          const deliver = () => {
            if (this._terminated) return;
            if (typeof this.onmessage === 'function') {
              this.onmessage({ data: structuredClone(payload) });
            }
          };
          if (workerStats.messageDelayMs > 0) {
            const t = setTimeout(() => {
              this._pendingTimers.delete(t);
              deliver();
            }, workerStats.messageDelayMs);
            this._pendingTimers.add(t);
          } else {
            const t = setTimeout(() => {
              this._pendingTimers.delete(t);
              deliver();
            }, 0);
            this._pendingTimers.add(t);
          }
        }
      };

      const workerCtx = vm.createContext({
        self: workerSelf
      });
      vm.runInContext(workerSource, workerCtx, { filename: 'ai-workspace-regex-worker.js' });
      this._workerSelf = workerSelf;
    }

    postMessage(msg) {
      if (this._terminated) return;
      const clonedMsg = structuredClone(msg);
      if (workerStats.crashOnPattern && clonedMsg.pattern === workerStats.crashOnPattern) {
        const t = setTimeout(() => {
          this._pendingTimers.delete(t);
          if (!this._terminated && typeof this.onerror === 'function') {
            this.onerror({ message: 'Simulated Worker Runtime Crash' });
          }
        }, 2);
        this._pendingTimers.add(t);
        return;
      }
      if (workerStats.hangOnPattern && clonedMsg.pattern === workerStats.hangOnPattern) {
        if (typeof workerStats.hangSignalOnStart === 'function') {
          workerStats.hangSignalOnStart(this, clonedMsg);
        }
        // 模拟灾难性回溯：不回传正常结果；若启用延迟幽灵消息检查，在终止后尝试向 onmessage 残留投递测试屏蔽效果
        if (workerStats.sendLateMessageAfterTerminate) {
          const savedHandler = () => this.onmessage;
          const ghostTimer = setTimeout(() => {
            this._pendingTimers.delete(ghostTimer);
            const h = savedHandler();
            if (typeof h === 'function') {
              h({
                data: {
                  requestId: clonedMsg.requestId,
                  ok: true,
                  status: 'success',
                  matched: true,
                  output: 'LATE_GHOST_OUTPUT',
                  matchCount: 1,
                  producedReplacementLen: 17,
                  durationMs: 999
                }
              });
            }
          }, 80);
          // 注意：有意不随 terminate() 清除该测试幽灵定时器，验证引擎自身 requestId/settled 防护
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
    'js/ai-workspace-regex-tools.js',
    'js/ai-workspace-regex-test.js',
    'js/ai-workspace-regex-preview.js',
    'js/ai-workspace-regex-transfer.js'
  ];
  if (!options.omitEngine) {
    filesToLoad.push('js/ai-workspace-regex-engine.js');
  }
  filesToLoad.push('js/ai-workspace-settings.js');

  for (const file of filesToLoad) {
    vm.runInContext(readRepoFile(file), ctx, { filename: file });
  }

  return { sandbox, ctx, configStore, doc, workerStats };
}

// ============================================================
// 3. 测试运行器与第 10.1 阶段 26 项 + 1~9 阶段回归用例
// ============================================================
const tests = [];
function test(name, fn) {
  tests.push({ name, fn });
}

// ---------- Case 1 & 2: 作用域严格校验 ----------
test('01. 缺少 scope 参数应明确拒绝（无默认作用域兜底）', async () => {
  const { sandbox } = createTestHarness();
  const Eng = sandbox.AiWorkspaceRegexEngine;
  const res = await Eng.executeRegexPipeline({ input: 'hello' });
  assert.equal(res.ok, false);
  assert.equal(res.status, 'invalid_scope');
  assert.equal(res.scope, null);
  assert.equal(res.output, 'hello');
  assert.equal(res.changed, false);
  assert.equal(res.error.code, 'INVALID_SCOPE');

  await assert.rejects(() => Eng.getExecutableRegexRules(), (e) => e.code === 'INVALID_SCOPE');
  await assert.rejects(() => Eng.createRegexExecutionSnapshot(''), (e) => e.code === 'INVALID_SCOPE');
});

test('02. 非法 scope（如 other/null）与从文本猜测均被禁止', async () => {
  const { sandbox } = createTestHarness();
  const Eng = sandbox.AiWorkspaceRegexEngine;
  const res1 = await Eng.executeRegexPipeline({ scope: 'other', input: 'zhiyu: dream' });
  assert.equal(res1.ok, false);
  assert.equal(res1.status, 'invalid_scope');
  assert.equal(res1.output, 'zhiyu: dream');

  const res2 = await Eng.executeRegexPipeline({ scope: null, input: 'dream' });
  assert.equal(res2.status, 'invalid_scope');
});

// ---------- Case 3: 跨作用域强隔离 ----------
test('03. 知屿与织梦作用域严格隔离（含索引污染防御）', async () => {
  const { sandbox, configStore } = createTestHarness();
  const Api = sandbox.AiWorkspaceRegex;
  const Eng = sandbox.AiWorkspaceRegexEngine;

  await Api.createRegexRule('zhiyu', {
    name: '知屿替换', pattern: 'foo', flags: 'g', replacement: 'ZHIYU', enabled: true
  });
  const dreamRule = await Api.createRegexRule('dream', {
    name: '织梦替换', pattern: 'foo', flags: 'g', replacement: 'DREAM', enabled: true
  });

  // 故意把 dream 规则 ID 塞进 zhiyu 索引，验证双层校验拦截跨作用域规则
  const zIds = configStore.get('aiw_regex_rule_ids_zhiyu');
  configStore.set('aiw_regex_rule_ids_zhiyu', [...zIds, dreamRule.id]);

  const zRes = await Eng.executeRegexPipeline({ scope: 'zhiyu', input: 'say foo' });
  assert.equal(zRes.ok, true);
  assert.equal(zRes.status, 'success');
  assert.equal(zRes.output, 'say ZHIYU');

  const dRes = await Eng.executeRegexPipeline({ scope: 'dream', input: 'say foo' });
  assert.equal(dRes.ok, true);
  assert.equal(dRes.status, 'success');
  assert.equal(dRes.output, 'say DREAM');
});

// ---------- Case 4 & 5 & 6: 空规则、全禁用与混排过滤 ----------
test('04. 空规则列表返回 no_rules 且原样返回文本', async () => {
  const { sandbox } = createTestHarness();
  const Eng = sandbox.AiWorkspaceRegexEngine;
  const res = await Eng.executeRegexPipeline({ scope: 'zhiyu', input: 'raw text' });
  assert.equal(res.ok, true);
  assert.equal(res.status, 'no_rules');
  assert.equal(res.output, 'raw text');
  assert.equal(res.changed, false);
  assert.equal(res.summary.totalRules, 0);
});

test('05. 仅有禁用规则时返回 no_rules', async () => {
  const { sandbox } = createTestHarness();
  const Api = sandbox.AiWorkspaceRegex;
  const Eng = sandbox.AiWorkspaceRegexEngine;
  await Api.createRegexRule('dream', { name: '禁用1', pattern: 'a', flags: 'g', replacement: 'b', enabled: false });
  await Api.createRegexRule('dream', { name: '禁用2', pattern: 'c', flags: 'g', replacement: 'd', enabled: false });
  const res = await Eng.executeRegexPipeline({ scope: 'dream', input: 'ac' });
  assert.equal(res.ok, true);
  assert.equal(res.status, 'no_rules');
  assert.equal(res.output, 'ac');
  assert.equal(res.summary.skippedRules, 2);
});

test('06. 混有启用与禁用规则时仅执行启用规则', async () => {
  const { sandbox } = createTestHarness();
  const Api = sandbox.AiWorkspaceRegex;
  const Eng = sandbox.AiWorkspaceRegexEngine;
  await Api.createRegexRule('zhiyu', { name: '启用', pattern: 'a', flags: 'g', replacement: 'A', enabled: true });
  await Api.createRegexRule('zhiyu', { name: '禁用', pattern: 'b', flags: 'g', replacement: 'B', enabled: false });
  const res = await Eng.executeRegexPipeline({ scope: 'zhiyu', input: 'ab' });
  assert.equal(res.status, 'success');
  assert.equal(res.output, 'Ab');
  assert.equal(res.summary.attemptedRules, 1);
});

// ---------- Case 7 & 8: userVisible 不过滤 + 草稿/未确认导入隔离 ----------
test('07. userVisible=true 与 userVisible=false 规则均应参与执行', async () => {
  const { sandbox } = createTestHarness();
  const Api = sandbox.AiWorkspaceRegex;
  const Eng = sandbox.AiWorkspaceRegexEngine;
  await Api.createRegexRule('zhiyu', {
    name: '可见', pattern: 'x', flags: 'g', replacement: '1', enabled: true, userVisible: true
  });
  await Api.createRegexRule('zhiyu', {
    name: '隐藏执行规则', pattern: 'y', flags: 'g', replacement: '2', enabled: true, userVisible: false
  });
  const res = await Eng.executeRegexPipeline({ scope: 'zhiyu', input: 'xy' });
  assert.equal(res.status, 'success');
  assert.equal(res.output, '12');
  assert.equal(res.summary.matchedRules, 2);
});

test('08. 未保存编辑器草稿与未确认导入暂存不进入正式执行', async () => {
  const { sandbox, configStore } = createTestHarness();
  const Api = sandbox.AiWorkspaceRegex;
  const Eng = sandbox.AiWorkspaceRegexEngine;
  await Api.createRegexRule('zhiyu', { name: '官方规则', pattern: 'hi', flags: 'g', replacement: 'HI', enabled: true });

  // 写入草稿与未确认导入缓存
  configStore.set('aiw_regex_draft_zhiyu_new', { name: '草稿', pattern: 'HI', replacement: 'DRAFT', enabled: true });
  sandbox.localStorage.setItem('aiw_regex_draft_zhiyu_new', JSON.stringify({ pattern: 'HI', replacement: 'DRAFT' }));

  const res = await Eng.executeRegexPipeline({ scope: 'zhiyu', input: 'hi' });
  assert.equal(res.output, 'HI');
});

// ---------- Case 9 & 10: 顺序保持与多规则串行传递 ----------
test('09. 严格保持列表官方顺序（按 order 调整顺序后生效）', async () => {
  const { sandbox } = createTestHarness();
  const Api = sandbox.AiWorkspaceRegex;
  const Eng = sandbox.AiWorkspaceRegexEngine;

  const r1 = await Api.createRegexRule('zhiyu', { name: 'R1', pattern: 'step', flags: 'g', replacement: 'step1', enabled: true });
  const r2 = await Api.createRegexRule('zhiyu', { name: 'R2', pattern: 'step1', flags: 'g', replacement: 'final', enabled: true });

  const firstRun = await Eng.executeRegexPipeline({ scope: 'zhiyu', input: 'step' });
  assert.equal(firstRun.output, 'final');

  // 调换顺序：R2 在 R1 前，此时先匹配不到 step1，然后 R1 把 step 变成 step1
  await Api.reorderRegexRules('zhiyu', [r2.id, r1.id]);
  const secondRun = await Eng.executeRegexPipeline({ scope: 'zhiyu', input: 'step' });
  assert.equal(secondRun.output, 'step1');
});

test('10. 多规则串行流水线按 1->2->3 依次传递文本', async () => {
  const { sandbox } = createTestHarness();
  const Api = sandbox.AiWorkspaceRegex;
  const Eng = sandbox.AiWorkspaceRegexEngine;
  await Api.createRegexRule('dream', { name: '清前缀', pattern: '^\\[AI\\]\\s*', flags: '', replacement: '', enabled: true });
  await Api.createRegexRule('dream', { name: '改引号', pattern: '"([^"]+)"', flags: 'g', replacement: '「$1」', enabled: true });
  await Api.createRegexRule('dream', { name: '加角标', pattern: '$', flags: '', replacement: ' *', enabled: true });

  const res = await Eng.executeRegexPipeline({ scope: 'dream', input: '[AI] 她说"你好"' });
  assert.equal(res.status, 'success');
  assert.equal(res.output, '她说「你好」 *');
  assert.equal(res.summary.matchedRules, 3);
});

// ---------- Case 11 & 12 & 13: 保存字段原样执行、flags 语义、捕获与特殊替换 ----------
test('11. 按已保存的 pattern/flags/replacement 原样执行（不按 toolOptions 重新生成）', async () => {
  const { sandbox } = createTestHarness();
  const Api = sandbox.AiWorkspaceRegex;
  const Eng = sandbox.AiWorkspaceRegexEngine;

  await Api.createRegexRule('zhiyu', {
    name: '手工微调工具规则',
    mode: 'tool',
    category: 'symbol',
    toolOptions: { startSymbol: '[', endSymbol: ']' },
    pattern: '<custom>(.*?)</custom>',
    flags: 'g',
    replacement: '[$1]',
    enabled: true
  });

  const res = await Eng.executeRegexPipeline({ scope: 'zhiyu', input: '[原样] <custom>新</custom>' });
  assert.equal(res.output, '[原样] [新]');
});

test('12. 严格遵循 flags 语义（不擅自补 g 修饰符）', async () => {
  const { sandbox, configStore } = createTestHarness();
  const Api = sandbox.AiWorkspaceRegex;
  const Eng = sandbox.AiWorkspaceRegexEngine;

  const r1 = await Api.createRegexRule('zhiyu', { name: '仅i无g', pattern: 'cat', flags: 'i', replacement: 'dog', enabled: true });
  const r2 = await Api.createRegexRule('dream', { name: '空flags占位', pattern: 'a', flags: 'm', replacement: 'b', enabled: true });
  // 验证如果库中存了明确空字符串 flags 也不补 g
  const rawDreamRule = configStore.get('aiw_regex_rule_' + r2.id);
  rawDreamRule.flags = '';
  configStore.set('aiw_regex_rule_' + r2.id, rawDreamRule);

  const res1 = await Eng.executeRegexPipeline({ scope: 'zhiyu', input: 'CAT cat Cat' });
  assert.equal(res1.output, 'dog cat Cat');

  const res2 = await Eng.executeRegexPipeline({ scope: 'dream', input: 'aaa' });
  assert.equal(res2.output, 'baa');
  assert.ok(r1.id);
});

test('13. 原生替换符 $1/$2/$<name>/$&/$$/$`/$’ 与未命名组字面量语义正确', async () => {
  const { sandbox } = createTestHarness();
  const Api = sandbox.AiWorkspaceRegex;
  const Eng = sandbox.AiWorkspaceRegexEngine;

  await Api.createRegexRule('zhiyu', {
    name: '命名与编号混合',
    pattern: '(?<verb>say):(\\w+)',
    flags: 'g',
    replacement: "[$<verb>][$2][$$][$`][$&][$']",
    enabled: true
  });

  const input = 'A say:hi Z';
  const expected = input.replace(/(?<verb>say):(\w+)/g, "[$<verb>][$2][$$][$`][$&][$']");
  const res = await Eng.executeRegexPipeline({ scope: 'zhiyu', input });
  assert.equal(res.output, expected);
});

// ---------- Case 14 & 15 & 16: 未命中、空替换、Unicode/零宽/多行 ----------
test('14. 无规则命中时返回 no_match 且不改变文本', async () => {
  const { sandbox } = createTestHarness();
  const Api = sandbox.AiWorkspaceRegex;
  const Eng = sandbox.AiWorkspaceRegexEngine;
  await Api.createRegexRule('zhiyu', { name: '无匹配', pattern: 'XYZ123', flags: 'g', replacement: 'hit', enabled: true });

  const res = await Eng.executeRegexPipeline({ scope: 'zhiyu', input: 'plain message' });
  assert.equal(res.ok, true);
  assert.equal(res.status, 'no_match');
  assert.equal(res.changed, false);
  assert.equal(res.output, 'plain message');
  assert.equal(res.diagnostics[0].status, 'unmatched');
});

test('15. 替换结果为空字符串 "" 合法保留，不报错也不回退原文本', async () => {
  const { sandbox } = createTestHarness();
  const Api = sandbox.AiWorkspaceRegex;
  const Eng = sandbox.AiWorkspaceRegexEngine;
  await Api.createRegexRule('zhiyu', { name: '清空标签', pattern: '<thought>[\\s\\S]*?</thought>', flags: 'g', replacement: '', enabled: true });

  const res = await Eng.executeRegexPipeline({ scope: 'zhiyu', input: '<thought>内部思考</thought>' });
  assert.equal(res.ok, true);
  assert.equal(res.status, 'success');
  assert.equal(res.output, '');
  assert.equal(res.changed, true);
});

test('16. 多行、Unicode 代理对与零宽断言正确推进不死循环', async () => {
  const { sandbox } = createTestHarness();
  const Api = sandbox.AiWorkspaceRegex;
  const Eng = sandbox.AiWorkspaceRegexEngine;
  await Api.createRegexRule('zhiyu', { name: '行首加前缀', pattern: '^', flags: 'gm', replacement: '> ', enabled: true });
  await Api.createRegexRule('zhiyu', { name: 'Unicode零宽切分', pattern: '(?:)', flags: 'gu', replacement: '|', enabled: false });

  const res1 = await Eng.executeRegexPipeline({ scope: 'zhiyu', input: '第一行\n第二行' });
  assert.equal(res1.output, '> 第一行\n> 第二行');

  // 独立测试 Unicode 零宽代理对 😀
  const list = await Api.listRegexRules('zhiyu');
  await Api.deleteRegexRule('zhiyu', list[0].id);
  await Api.setRegexRuleEnabled('zhiyu', list[1].id, true);
  const inputU = '😀a';
  const res2 = await Eng.executeRegexPipeline({ scope: 'zhiyu', input: inputU });
  assert.equal(res2.output, inputU.replace(/(?:)/gu, '|'));
});

// ---------- Case 17 & 18: 执行快照不可变 + 原输入不修改 ----------
test('17. 执行期间修改/删除/禁用规则不影响本次已开始的执行快照', async () => {
  const { sandbox, workerStats } = createTestHarness();
  const Api = sandbox.AiWorkspaceRegex;
  const Eng = sandbox.AiWorkspaceRegexEngine;

  const r1 = await Api.createRegexRule('zhiyu', { name: 'R1', pattern: 'a', flags: 'g', replacement: 'b', enabled: true });
  const r2 = await Api.createRegexRule('zhiyu', { name: 'R2', pattern: 'b', flags: 'g', replacement: 'c', enabled: true });

  const snap = await Eng.createRegexExecutionSnapshot('zhiyu');
  assert.equal(Object.isFrozen(snap), true);
  assert.equal(Object.isFrozen(snap.rules), true);
  assert.equal(Object.isFrozen(snap.rules[0]), true);

  workerStats.messageDelayMs = 30;
  const execPromise = Eng.executeRegexPipeline({ scope: 'zhiyu', input: 'a' });

  // 任务发出后立即删掉 r2、篡改 r1
  await new Promise((r) => setTimeout(r, 8));
  await Api.updateRegexRule('zhiyu', r1.id, { replacement: 'MUTATED' });
  await Api.deleteRegexRule('zhiyu', r2.id);

  const res = await execPromise;
  assert.equal(res.status, 'success');
  assert.equal(res.output, 'c'); // 仍严格按开始前的快照执行 a->b->c
});

test('18. 原始输入字符串与外部传入对象均不被原地修改', async () => {
  const { sandbox } = createTestHarness();
  const Api = sandbox.AiWorkspaceRegex;
  const Eng = sandbox.AiWorkspaceRegexEngine;
  await Api.createRegexRule('dream', { name: '改写', pattern: 'hello', flags: 'g', replacement: 'world', enabled: true });

  const original = 'hello';
  const limits = Object.freeze({ ruleTimeoutMs: 500 });
  const context = Object.freeze({ source: 'unit-test' });
  const res = await Eng.executeRegexPipeline({ scope: 'dream', input: original, limits, context });
  assert.equal(original, 'hello');
  assert.equal(res.output, 'world');
});

// ---------- Case 19: 单规则异常隔离 + 主线程禁止执行用户正则 ----------
test('19. 错误正则规则隔离跳过并记录诊断，不自动禁用规则，且主线程不执行 RegExp.exec/test', async () => {
  const { sandbox, configStore } = createTestHarness();
  const Api = sandbox.AiWorkspaceRegex;
  const Eng = sandbox.AiWorkspaceRegexEngine;

  await Api.createRegexRule('zhiyu', { name: '正常前序', pattern: 'a', flags: 'g', replacement: 'A', enabled: true });
  const badRule = await Api.createRegexRule('zhiyu', { name: '损坏占位', pattern: 'tmp', flags: 'g', replacement: 'X', enabled: true });
  await Api.createRegexRule('zhiyu', { name: '正常后续', pattern: 'b', flags: 'g', replacement: 'B', enabled: true });

  // 直接破坏已存规则语法为未闭合括号
  const rawBad = configStore.get('aiw_regex_rule_' + badRule.id);
  rawBad.pattern = '(unclosed';
  configStore.set('aiw_regex_rule_' + badRule.id, rawBad);

  // 监测主线程 RegExp.prototype.exec / test 是否被调用（独立 realm 仅监控主线程沙箱）
  const { ctx } = (() => {
    const c = createTestHarness();
    return c;
  })();
  const localHarness = createTestHarness();
  const HApi = localHarness.sandbox.AiWorkspaceRegex;
  const HEng = localHarness.sandbox.AiWorkspaceRegexEngine;
  await HApi.createRegexRule('zhiyu', { name: '正常前序', pattern: 'a', flags: 'g', replacement: 'A', enabled: true });
  const hBad = await HApi.createRegexRule('zhiyu', { name: '损坏占位', pattern: 'tmp', flags: 'g', replacement: 'X', enabled: true });
  await HApi.createRegexRule('zhiyu', { name: '正常后续', pattern: 'b', flags: 'g', replacement: 'B', enabled: true });
  const hRawBad = localHarness.configStore.get('aiw_regex_rule_' + hBad.id);
  hRawBad.pattern = '(unclosed';
  localHarness.configStore.set('aiw_regex_rule_' + hBad.id, hRawBad);

  const mainThreadCalls = [];
  const CtxRegExp = vm.runInContext('RegExp', localHarness.ctx);
  const origExec = CtxRegExp.prototype.exec;
  const origTest = CtxRegExp.prototype.test;
  CtxRegExp.prototype.exec = function(...args) { mainThreadCalls.push({ fn: 'exec', src: this.source }); return origExec.apply(this, args); };
  CtxRegExp.prototype.test = function(...args) { mainThreadCalls.push({ fn: 'test', src: this.source }); return origTest.apply(this, args); };

  try {
    const res = await HEng.executeRegexPipeline({ scope: 'zhiyu', input: 'ab' });
    assert.equal(res.ok, true);
    assert.equal(res.status, 'partial_success');
    assert.equal(res.output, 'AB');
    assert.equal(res.summary.failedRules, 1);
    assert.equal(res.summary.matchedRules, 2);
    assert.equal(res.diagnostics[1].status, 'failed');
    assert.equal(res.diagnostics[1].errorCode, 'INVALID_REGEX_SYNTAX');
    assert.equal(mainThreadCalls.length, 0, '主线程绝不允许直接执行用户正则: ' + JSON.stringify(mainThreadCalls));

    // 确认错误规则未被自动关闭或删除
    const storedAfter = await HApi.getRegexRule('zhiyu', hBad.id);
    assert.equal(storedAfter.enabled, true);
  } finally {
    CtxRegExp.prototype.exec = origExec;
    CtxRegExp.prototype.test = origTest;
  }
});

// ---------- Case 20: 单规则超时真正 terminate Worker 并继续后续规则 + 单任务复用 1 个 Worker ----------
test('20. 单规则超时真实终止 Worker 并保留中间结果继续后续规则，且正常多规则复用单 Worker', async () => {
  const { sandbox, workerStats } = createTestHarness();
  const Api = sandbox.AiWorkspaceRegex;
  const Eng = sandbox.AiWorkspaceRegexEngine;

  // 先测正常多规则复用
  await Api.createRegexRule('zhiyu', { name: 'R1', pattern: '1', flags: 'g', replacement: '2', enabled: true });
  await Api.createRegexRule('zhiyu', { name: 'R2', pattern: '2', flags: 'g', replacement: '3', enabled: true });
  await Api.createRegexRule('zhiyu', { name: 'R3', pattern: '3', flags: 'g', replacement: '4', enabled: true });

  const reuseRes = await Eng.executeRegexPipeline({ scope: 'zhiyu', input: '1' });
  assert.equal(reuseRes.output, '4');
  assert.equal(workerStats.createdCount, 1, '3 条健康规则应复用同一个受控 Worker');
  assert.equal(workerStats.terminatedCount, 1, '任务结束应及时销毁 Worker');

  // 再测单规则超时终止 + 幽灵延迟消息拦截 + 后续规则继续
  const slowHarness = createTestHarness();
  const SApi = slowHarness.sandbox.AiWorkspaceRegex;
  const SEng = slowHarness.sandbox.AiWorkspaceRegexEngine;
  slowHarness.workerStats.hangOnPattern = '(a+)+$';
  slowHarness.workerStats.sendLateMessageAfterTerminate = true;

  await SApi.createRegexRule('zhiyu', { name: 'Step1', pattern: 'start', flags: 'g', replacement: 'mid', enabled: true });
  await SApi.createRegexRule('zhiyu', { name: 'HangRule', pattern: '(a+)+$', flags: '', replacement: 'BAD', enabled: true });
  await SApi.createRegexRule('zhiyu', { name: 'Step3', pattern: 'mid', flags: 'g', replacement: 'done', enabled: true });

  const timeoutRes = await SEng.executeRegexPipeline({
    scope: 'zhiyu',
    input: 'start',
    limits: { ruleTimeoutMs: 40, taskTimeoutMs: 1500 }
  });
  // 等待确认残留幽灵消息已被屏蔽
  await new Promise((r) => setTimeout(r, 100));

  assert.equal(timeoutRes.ok, true);
  assert.equal(timeoutRes.status, 'partial_success');
  assert.equal(timeoutRes.output, 'done');
  assert.equal(timeoutRes.diagnostics[1].status, 'timeout');
  assert.equal(timeoutRes.diagnostics[1].errorCode, 'RULE_EXECUTION_TIMEOUT');
  assert.ok(slowHarness.workerStats.terminatedCount >= 2, '超时规则 Worker 必须被立即 terminate，随后重建 Worker 完成第 3 条并清理');
});

// ---------- Case 21: 总任务超时保护 ----------
test('21. 总体任务超时触发安全回退并终止活跃 Worker', async () => {
  const { sandbox, workerStats } = createTestHarness();
  const Api = sandbox.AiWorkspaceRegex;
  const Eng = sandbox.AiWorkspaceRegexEngine;
  workerStats.hangOnPattern = 'WAIT_FOREVER';

  await Api.createRegexRule('dream', { name: '先改一半', pattern: 'hi', flags: 'g', replacement: 'PARTIAL', enabled: true });
  await Api.createRegexRule('dream', { name: '卡死规则', pattern: 'WAIT_FOREVER', flags: 'g', replacement: 'NOPE', enabled: true });

  const res = await Eng.executeRegexPipeline({
    scope: 'dream',
    input: 'hi',
    limits: { ruleTimeoutMs: 800, taskTimeoutMs: 60 }
  });

  assert.equal(res.ok, false);
  assert.equal(res.status, 'timeout');
  assert.equal(res.output, 'hi', '总任务系统性超时应回退原始输入而非返回半成品');
  assert.equal(res.changed, false);
  assert.equal(workerStats.terminatedCount, 1);
});

// ---------- Case 22: 显式取消执行 ----------
test('22. cancelRegexExecution 可取消运行中任务并终止 Worker', async () => {
  const { sandbox, workerStats } = createTestHarness();
  const Api = sandbox.AiWorkspaceRegex;
  const Eng = sandbox.AiWorkspaceRegexEngine;

  let cancelTriggered = false;
  const reqId = Eng.createRequestId();
  workerStats.hangOnPattern = 'HANG_CANCEL';
  workerStats.hangSignalOnStart = () => {
    if (!cancelTriggered) {
      cancelTriggered = true;
      setTimeout(() => Eng.cancelRegexExecution(reqId), 15);
    }
  };

  await Api.createRegexRule('zhiyu', { name: '阻塞', pattern: 'HANG_CANCEL', flags: 'g', replacement: 'X', enabled: true });
  const res = await Eng.executeRegexPipeline({ requestId: reqId, scope: 'zhiyu', input: 'keep original' });

  assert.equal(res.ok, false);
  assert.equal(res.status, 'cancelled');
  assert.equal(res.output, 'keep original');
  assert.equal(workerStats.terminatedCount, 1);
});

// ---------- Case 23 & 24: 数量限制、长度限制、防膨胀与不允许放宽上限 ----------
test('23. 启用规则数超限返回 over_limit（不静默截断前 100 条），输入超限同样拒之门外', async () => {
  const { sandbox } = createTestHarness();
  const Api = sandbox.AiWorkspaceRegex;
  const Eng = sandbox.AiWorkspaceRegexEngine;

  for (let i = 0; i < 6; i++) {
    await Api.createRegexRule('zhiyu', { name: 'R' + i, pattern: 'a', flags: 'g', replacement: 'a', enabled: true });
  }

  const overRulesRes = await Eng.executeRegexPipeline({
    scope: 'zhiyu',
    input: 'a',
    limits: { maxRules: 5 }
  });
  assert.equal(overRulesRes.ok, false);
  assert.equal(overRulesRes.status, 'over_limit');
  assert.equal(overRulesRes.output, 'a');
  assert.equal(overRulesRes.summary.attemptedRules, 0);

  const overInputRes = await Eng.executeRegexPipeline({
    scope: 'zhiyu',
    input: 'x'.repeat(200),
    limits: { maxInputLen: 100 }
  });
  assert.equal(overInputRes.ok, false);
  assert.equal(overInputRes.status, 'over_limit');
  assert.equal(overInputRes.error.code, 'INPUT_TOO_LONG');

  // 验证调用方传入超大 limits 无法放宽硬上限
  const hugeInputRes = await Eng.executeRegexPipeline({
    scope: 'zhiyu',
    input: 'y'.repeat(102405),
    limits: { maxInputLen: 99999999 }
  });
  assert.equal(hugeInputRes.ok, false);
  assert.equal(hugeInputRes.status, 'over_limit');
});

test('24. 防替换膨胀炸弹：单条输出膨胀与多规则累计生成超限均拦截', async () => {
  const { sandbox } = createTestHarness();
  const Api = sandbox.AiWorkspaceRegex;
  const Eng = sandbox.AiWorkspaceRegexEngine;

  const base = 'ABCD'.repeat(50); // 200 chars
  // 单条内反复复制 $&$&$&...
  const rSingle = await Api.createRegexRule('zhiyu', {
    name: '膨胀炸弹',
    pattern: '.+',
    flags: 'gs',
    replacement: '$&'.repeat(30),
    enabled: true
  });
  const resSingle = await Eng.executeRegexPipeline({
    scope: 'zhiyu',
    input: base,
    limits: { maxOutputLen: 1000, isolateRuleFailure: false }
  });
  assert.equal(resSingle.ok, false);
  assert.equal(resSingle.output, base);
  assert.ok(['OUTPUT_TOO_LONG', 'REPLACEMENT_EXPANSION_LIMIT'].includes(resSingle.error.code));

  // 多规则累计膨胀拦截
  await Api.deleteRegexRule('zhiyu', rSingle.id);
  for (let i = 0; i < 4; i++) {
    await Api.createRegexRule('zhiyu', { name: '扩增' + i, pattern: 'Z', flags: 'g', replacement: 'Z' + 'X'.repeat(60), enabled: true });
  }
  const cumRes = await Eng.executeRegexPipeline({
    scope: 'zhiyu',
    input: 'Z',
    limits: { maxOutputLen: 500, maxTotalGeneratedLen: 150 }
  });
  assert.equal(cumRes.ok, false);
  assert.equal(cumRes.status, 'over_limit');
  assert.equal(cumRes.error.code, 'CUMULATIVE_EXPANSION_OVER_LIMIT');
  assert.equal(cumRes.output, 'Z');
});

// ---------- Case 25: Worker 不可用安全降级 ----------
test('25. Worker 不可用时安全返回 worker_unavailable 且不在主线程强行执行', async () => {
  const { sandbox } = createTestHarness({ disableWorker: true });
  const Api = sandbox.AiWorkspaceRegex;
  const Eng = sandbox.AiWorkspaceRegexEngine;
  await Api.createRegexRule('zhiyu', { name: '正常', pattern: 'foo', flags: 'g', replacement: 'bar', enabled: true });

  const res = await Eng.executeRegexPipeline({ scope: 'zhiyu', input: 'foo' });
  assert.equal(res.ok, false);
  assert.equal(res.status, 'worker_unavailable');
  assert.equal(res.output, 'foo');
});

// ---------- Case 26: 并发执行互不干扰 + 队列上限保护 + 诊断隐私保护 ----------
test('26. 并发任务互不串扰、队列满保护及诊断信息零原文泄漏', async () => {
  const { sandbox, workerStats } = createTestHarness();
  const Api = sandbox.AiWorkspaceRegex;
  const Eng = sandbox.AiWorkspaceRegexEngine;
  workerStats.messageDelayMs = 15;

  await Api.createRegexRule('zhiyu', { name: '知屿标签', pattern: 'TAG', flags: 'g', replacement: '[Z]', enabled: true });
  await Api.createRegexRule('dream', { name: '织梦标签', pattern: 'TAG', flags: 'g', replacement: '[D]', enabled: true });

  const secretText = 'PRIVATE_CHAT_BODY_999 TAG';
  const [zRes, dRes] = await Promise.all([
    Eng.executeRegexPipeline({ scope: 'zhiyu', input: secretText }),
    Eng.executeRegexPipeline({ scope: 'dream', input: secretText })
  ]);

  assert.equal(zRes.output, 'PRIVATE_CHAT_BODY_999 [Z]');
  assert.equal(dRes.output, 'PRIVATE_CHAT_BODY_999 [D]');
  const serializedDiag = JSON.stringify(zRes.diagnostics);
  assert.equal(serializedDiag.includes('PRIVATE_CHAT_BODY_999'), false, '诊断对象不得包含原始文本或完整匹配原文');

  // 验证超出并发+队列容量时直接拒绝而不无限堆积
  const floodPromises = [];
  for (let i = 0; i < 30; i++) {
    floodPromises.push(Eng.executeRegexPipeline({ scope: 'zhiyu', input: secretText }));
  }
  const floodResults = await Promise.all(floodPromises);
  assert.equal(floodResults.some((r) => r.status === 'over_limit' && r.error && r.error.code === 'QUEUE_FULL'), true);
});

// ---------- Case 27: 前 1~9 阶段整体回归与引擎缺席优雅降级 ----------
test('27. 1~9 阶段完整回归（8.2 测试模式兼容性、工具/捕获/预览/导入导出/UI 弹窗与引擎缺席降级）', async () => {
  // 27a. 验证引擎未加载时，管理页、编辑弹窗、8.2 测试、8.3 预览与 9.x 导入导出仍完好降级运行
  const { sandbox, doc } = createTestHarness({ omitEngine: true });
  assert.equal(sandbox.AiWorkspaceRegexEngine, undefined);

  const rootZ = doc.createElement('div');
  const rootD = doc.createElement('div');
  doc.body.appendChild(rootZ);
  doc.body.appendChild(rootD);
  sandbox.mountRegexManagementPage(rootZ, 'zhiyu');
  sandbox.mountRegexManagementPage(rootD, 'dream');
  await new Promise((r) => setTimeout(r, 20));

  const newBtnZ = rootZ.querySelector('#aiw-regex-new-btn-zhiyu');
  assert.ok(newBtnZ, '知屿新建正则按钮应正常渲染');
  newBtnZ.click();
  await new Promise((r) => setTimeout(r, 15));
  assert.ok(doc.querySelector('.aiw-regex-editor-modal'), '知屿新建正则弹窗应正常打开');

  // 关闭知屿弹窗后检查织梦
  doc.querySelector('[data-re-modal-close="true"]')?.click();
  const newBtnD = rootD.querySelector('#aiw-regex-new-btn-dream');
  assert.ok(newBtnD, '织梦新建正则按钮应正常渲染');
  newBtnD.click();
  await new Promise((r) => setTimeout(r, 15));
  assert.ok(doc.querySelector('.aiw-regex-editor-modal'), '织梦新建正则弹窗应正常打开');
  doc.querySelector('[data-re-modal-close="true"]')?.click();

  // 27b. 验证 8.2 测试模式仍保留完整 matches 明细与截断提示（未被 10.1 pipeline 模式破坏）
  const testRes = await sandbox.AiWorkspaceRegexTest.runRegexTest({
    pattern: '(\\w+)-(\\d+)',
    flags: 'g',
    replacement: '$2:$1',
    input: 'item-1 item-2'
  });
  assert.equal(testRes.ok, true);
  assert.equal(testRes.matchCount, 2);
  assert.equal(testRes.matches.length, 2);
  assert.equal(testRes.output, '1:item 2:item');

  // 27c. 验证 4 种工具生成器、捕获组解析、8.3 CSS 安全清理与 9.x 导入导出/冲突/跨业务迁移完整回归
  const capRes = sandbox.AiWorkspaceRegexTools.parseRegexCaptures('(?<tag>\\w+)=(\\d+)', 'g');
  assert.equal(capRes.ok, true);
  assert.equal(capRes.captures.length, 2);

  for (const cat of ['component', 'symbol', 'textStyle', 'filter']) {
    const gen = sandbox.AiWorkspaceRegexTools.generateRegexFromTool({
      category: cat,
      target: cat === 'component' ? '<card>{{title}}</card>' : (cat === 'textStyle' ? '重要' : ''),
      options: cat === 'symbol' ? { startSymbol: '“', endSymbol: '”' } : (cat === 'filter' ? { filterType: 'literal', keywords: ['敏感'] } : {})
    });
    assert.equal(gen.ok, true, '工具生成器应正常运行: ' + cat);
    assert.ok(gen.pattern, '工具生成器应产出 pattern: ' + cat);
  }

  const cssWarnings = [];
  const cssRes = sandbox.AiWorkspaceRegexPreview.sanitizeCssStylesheet('.card{color:red;background:url(javascript:alert(1));position:fixed;}@import url(evil);', cssWarnings);
  assert.equal(typeof cssRes, 'string');
  assert.equal(cssRes.includes('javascript:'), false);
  assert.equal(cssRes.includes('@import'), false);
  assert.ok(cssWarnings.length > 0);
  assert.equal(sandbox.AiWorkspaceRegexPreview.getRecommendedPreviewMode({ mode: 'tool', category: 'component' }), 'html');

  const Api = sandbox.AiWorkspaceRegex;
  const Transfer = sandbox.AiWorkspaceRegexTransfer;
  const created = await Api.createRegexRule('zhiyu', { name: '导出测试', pattern: 'x', flags: 'g', replacement: 'y', enabled: true });
  const exportRes = Transfer.buildRegexExportPayload('zhiyu', [created]);
  assert.equal(exportRes.payload.format, 'ai-workspace-regex');
  assert.equal(exportRes.payload.rules.length, 1);

  const parsedObj = Transfer.parseRegexImportText(exportRes.jsonText);
  const validated = Transfer.validateRegexImportPayload(parsedObj.payload);
  assert.equal(validated.ok, true);
  assert.equal(validated.rawRules.length, 1);
  const analysis = await Transfer.detectRegexImportConflicts('dream', validated);
  const execPlan = Transfer.buildRegexImportPlan('dream', analysis);
  await Transfer.commitRegexImportPlan('dream', execPlan);
  const dreamRules = await Api.listRegexRules('dream');
  assert.equal(dreamRules.length, 1);
  assert.equal(dreamRules[0].scope, 'dream');
});

// ============================================================
// 运行全部用例
// ============================================================
let passed = 0;
let failed = 0;

for (const t of tests) {
  try {
    await t.fn();
    passed += 1;
    console.log(`PASS  ${t.name}`);
  } catch (err) {
    failed += 1;
    console.error(`FAIL  ${t.name}`);
    console.error(err && err.stack ? err.stack : err);
  }
}

console.log(`\nSummary: ${passed}/${tests.length} passed, ${failed} failed.`);
if (failed > 0) {
  process.exit(1);
}
