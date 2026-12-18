import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import path from 'node:path';

const ROOT = process.cwd();

function createMockEl(tag = 'div') {
  const el = {
    tagName: tag.toUpperCase(),
    className: '',
    textContent: '',
    innerHTML: '',
    children: [],
    parentNode: null,
    attrs: new Map(),
    listeners: new Map(),
    setAttribute(k, v) { el.attrs.set(k, String(v)); },
    getAttribute(k) { return el.attrs.get(k) || null; },
    appendChild(c) { c.parentNode = el; el.children.push(c); return c; },
    removeChild(c) {
      const i = el.children.indexOf(c);
      if (i !== -1) el.children.splice(i, 1);
      c.parentNode = null;
      return c;
    },
    addEventListener(t, fn) {
      if (!el.listeners.has(t)) el.listeners.set(t, []);
      el.listeners.get(t).push(fn);
    }
  };
  return el;
}

function createEnv(storageMock) {
  const sandbox = {
    console,
    document: { createElement: (t) => createMockEl(t) },
    AiWorkspaceStorage: storageMock,
    Math, Object, Array, Number, String, Boolean, RegExp, Date, Map, Set, Promise
  };
  sandbox.window = sandbox;
  sandbox.globalThis = sandbox;
  vm.createContext(sandbox);
  const code = fs.readFileSync(path.join(ROOT, 'js/ai-workspace-memory-archive.js'), 'utf8');
  vm.runInContext(code, sandbox, { filename: 'js/ai-workspace-memory-archive.js' });
  return sandbox.AiWorkspaceMemoryArchive;
}

test('10.6.5: 默认测试开关双关闭、只读适配器注册与隔离缓存', async () => {
  const ma = createEnv({});
  const sw = ma.getArchiveTestSwitches();
  assert.equal(sw.zhiyu, false);
  assert.equal(sw.dream, false);

  const host = createMockEl('div');
  const blocked = ma.mountMemoryArchivePanel({ scope: 'zhiyu', hostContainer: host });
  assert.equal(blocked.ok, false);
  assert.equal(blocked.errorCode, 'FEATURE_DISABLED');

  let calls = 0;
  ma.registerMemoryArchiveAdapter('zhiyu', {
    load: async () => {
      calls += 1;
      return { scope: 'zhiyu', longTermByCategory: { '偏好': [{ id: '1', title: '饮品', content: '温拿铁' }] }, unknownCategoryItems: [], shortTermItems: [] };
    }
  });
  const r1 = await ma.loadMemoryArchive({ scope: 'zhiyu', contextId: 'c1', conversationId: 'conv1' });
  const r2 = await ma.loadMemoryArchive({ scope: 'zhiyu', contextId: 'c1', conversationId: 'conv1' });
  assert.equal(r1.fromCache, false);
  assert.equal(r2.fromCache, true);
  assert.equal(calls, 1);

  const diag = ma.getDiagnosticsSnapshot();
  assert.equal(diag.cacheHits, 1);
  assert.equal(diag.cacheMisses, 1);
});

test('10.6.6: 知屿记忆档案结构（2 个一级 + 7 个长期分类 + 短期摘要 + 未知分类保留）', async () => {
  const ma = createEnv({
    listMemories: async () => [
      { id: 'm1', projectId: '', category: '偏好', content: '喜欢温热的拿铁，不额外加糖。' },
      { id: 'm2', projectId: '', category: '项目', content: '正在开发弯弯小手机。' },
      { id: 'm3', projectId: 'other_proj', category: '偏好', content: '不应串入当前项目' },
      { id: 'm4', projectId: '', category: '旧自定义分类', content: '历史遗留内容应保留' }
    ],
    getChat: async (cid) => cid === 'chat_a'
      ? { id: 'chat_a', summary: '讨论了近期生活与项目进展。' }
      : { id: 'chat_other', summary: '其他会话摘要' }
  });

  assert.equal(ma.ZHIYU_LONG_TERM_CATEGORIES.length, 7);
  const res = await ma.loadMemoryArchive({ scope: 'zhiyu', contextId: 'zy_ctx', conversationId: 'chat_a', projectId: '' });
  assert.equal(res.ok, true);
  assert.equal(res.data.longTermByCategory['偏好'].length, 1);
  assert.equal(res.data.longTermByCategory['项目'].length, 1);
  assert.equal(res.data.unknownCategoryItems.length, 1);
  assert.equal(res.data.shortTermItems.length, 1);
  assert.equal(res.data.shortTermItems[0].content, '讨论了近期生活与项目进展。');
});

test('10.6.7: 织梦记忆档案结构（永久/长期分卷/短期/约定）与剧情分支严格隔离', async () => {
  const stories = {
    story_1: {
      id: 'story_1',
      branchId: 'main',
      permanentMemories: [{ id: 'p1', title: '核心设定', content: '故事发生在临海小城。' }],
      longTermMemories: [{ id: 'v1', title: '第一卷 · 初遇', content: '从陌生到熟悉。' }],
      shortTermMemories: [{ id: 's1', title: '雨夜咖啡馆', content: '两人在窗边聊天。' }],
      plotThreads: [{ id: 'a1', title: '明天的约定', content: '约好明天下午去书店。' }]
    },
    story_branch: {
      id: 'story_branch',
      branchId: 'branch_x',
      permanentMemories: [],
      longTermMemories: [],
      shortTermMemories: [{ id: 'sb1', content: '分支剧情记忆' }],
      plotThreads: []
    }
  };
  const ma = createEnv({
    getDreamStory: async (id) => stories[id] || null
  });

  const mainRes = await ma.loadMemoryArchive({ scope: 'dream', contextId: 'dr1', conversationId: 'story_1', branchId: 'main' });
  assert.equal(mainRes.ok, true);
  assert.equal(mainRes.data.permanentItems.length, 1);
  assert.equal(mainRes.data.longTermVolumes.length, 1);
  assert.equal(mainRes.data.shortTermItems.length, 1);
  assert.equal(mainRes.data.agreementItems.length, 1);
  assert.equal(mainRes.data.agreementItems[0].status, ''); // 不伪造不存在的状态字段

  // 跨分支请求被严格隔离
  const wrongBranch = await ma.loadMemoryArchive({ scope: 'dream', contextId: 'dr2', conversationId: 'story_1', branchId: 'branch_x', forceRefresh: true });
  assert.equal(wrongBranch.data.permanentItems.length, 0);
  assert.equal(wrongBranch.data.shortTermItems.length, 0);
});

test('10.6.5: 记忆正文含 HTML/script 时仅通过 textContent 展示且不进入宿主 innerHTML', () => {
  const ma = createEnv({});
  ma.setArchiveTestSwitch('zhiyu', true);
  const host = createMockEl('div');
  const mounted = ma.mountMemoryArchivePanel({
    scope: 'zhiyu',
    hostContainer: host,
    autoLoad: false,
    initialData: {
      scope: 'zhiyu',
      longTermByCategory: {
        '偏好': [{ id: 'xss1', title: '<img src=x onerror=alert(1)>', content: '<script>alert(1)</script> data-aiw-action="open"' }]
      },
      unknownCategoryItems: [],
      shortTermItems: []
    }
  });
  assert.equal(mounted.ok, true);
  assert.equal(mounted.root.innerHTML, '');
  ma.disposeMemoryArchiveContext(mounted.contextId);
});
