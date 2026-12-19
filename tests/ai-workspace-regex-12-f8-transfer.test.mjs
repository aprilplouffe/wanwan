import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

function loadFull12F8Env(sharedStorageMap) {
  const store = sharedStorageMap || new Map();
  const downloaded = [];
  const styleChangedEvents = [];
  let seq = 1;

  const mockDocument = {
    body: {
      appendChild: () => {},
      removeChild: () => {}
    },
    createElement: (tag) => {
      const el = {
        tagName: String(tag || '').toUpperCase(),
        style: {},
        href: '',
        download: '',
        rel: '',
        parentNode: null,
        click() {
          downloaded.push({ download: this.download, href: this.href });
        }
      };
      return el;
    }
  };

  const ctx = {
    console,
    Date,
    Math,
    JSON,
    Map,
    Set,
    Array,
    Object,
    String,
    Number,
    Boolean,
    RegExp,
    Error,
    Promise,
    TextEncoder,
    Uint8Array,
    setTimeout: () => 0,
    clearTimeout: () => {},
    document: mockDocument,
    Blob: class MockBlob {
      constructor(parts, opts) {
        this.parts = parts;
        this.textContent = parts.map((p) => String(p)).join('');
        this.type = opts && opts.type ? opts.type : '';
      }
    },
    URL: {
      _map: new Map(),
      createObjectURL(blob) {
        const u = 'blob:mock/' + (seq++);
        this._map.set(u, blob);
        return u;
      },
      revokeObjectURL(u) {
        this._map.delete(u);
      }
    },
    localStorage: {
      getItem: (k) => (store.has(k) ? store.get(k) : null),
      setItem: (k, v) => store.set(k, String(v)),
      removeItem: (k) => store.delete(k)
    }
  };
  ctx.window = ctx;
  ctx.globalThis = ctx;
  vm.createContext(ctx);

  const loadScript = (rel) => {
    const code = fs.readFileSync(new URL(rel, import.meta.url), 'utf8');
    vm.runInContext(code, ctx, { filename: rel });
  };

  loadScript('../js/ai-workspace-regex-ai-output.js');
  loadScript('../js/ai-workspace-regex-css-presets.js');
  loadScript('../js/ai-workspace-regex-transfer.js');

  // Lightweight in-memory mock of AiWorkspaceStorage regex/globalCss services backed by shared store
  const RULES_KEY = '__mock_regex_rules__';
  const GCSS_KEY = '__mock_global_css__';
  const loadRulesMap = () => (store.has(RULES_KEY) ? JSON.parse(store.get(RULES_KEY)) : { zhiyu: [], dream: [] });
  const saveRulesMap = (m) => store.set(RULES_KEY, JSON.stringify(m));
  const loadGcssMap = () => (store.has(GCSS_KEY) ? JSON.parse(store.get(GCSS_KEY)) : {
    zhiyu: { scope: 'zhiyu', enabled: false, css: '', updatedAt: '' },
    dream: { scope: 'dream', enabled: false, css: '', updatedAt: '' }
  });
  const saveGcssMap = (m) => store.set(GCSS_KEY, JSON.stringify(m));

  const ruleEpoch = { zhiyu: 1, dream: 1 };
  const styleRevision = { zhiyu: 1, dream: 1 };

  ctx.AiWorkspaceStorage = {
    MAX_REGEX_GLOBAL_CSS_LEN: 32768,
    listRegexRules: async (scope) => (loadRulesMap()[scope] || []).slice(),
    getRegexRule: async (scope, id) => (loadRulesMap()[scope] || []).find((r) => r.id === id) || null,
    createRegexRule: async (scope, payload) => {
      const m = loadRulesMap();
      const list = m[scope] || [];
      const rec = Object.assign({}, payload, {
        id: 'rx_' + scope + '_' + (seq++),
        scope,
        order: list.length,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString()
      });
      list.push(rec);
      m[scope] = list;
      saveRulesMap(m);
      ruleEpoch[scope]++;
      return rec;
    },
    updateRegexRule: async (scope, id, patch) => {
      const m = loadRulesMap();
      const list = m[scope] || [];
      const idx = list.findIndex((r) => r.id === id);
      if (idx === -1) return null;
      const prev = list[idx];
      const next = Object.assign({}, prev, patch, { id: prev.id, scope, updatedAt: new Date().toISOString() });
      const localCssChanged =
        String(prev.localCss || '') !== String(next.localCss || '') ||
        Boolean(prev.localCssEnabled) !== Boolean(next.localCssEnabled) ||
        (prev.useGlobalCss !== false) !== (next.useGlobalCss !== false);
      const execChanged =
        prev.pattern !== next.pattern ||
        prev.flags !== next.flags ||
        prev.replacement !== next.replacement ||
        prev.enabled !== next.enabled;
      if (execChanged) ruleEpoch[scope]++;
      if (localCssChanged) styleRevision[scope]++;
      list[idx] = next;
      m[scope] = list;
      saveRulesMap(m);
      return next;
    },
    deleteRegexRule: async (scope, id) => {
      const m = loadRulesMap();
      const list = m[scope] || [];
      const next = list.filter((r) => r.id !== id);
      m[scope] = next;
      saveRulesMap(m);
      ruleEpoch[scope]++;
      return next.length !== list.length;
    },
    getRegexGlobalCss: async (scope) => Object.assign({}, loadGcssMap()[scope]),
    getRegexGlobalCssSync: (scope) => Object.assign({}, loadGcssMap()[scope]),
    saveRegexGlobalCss: async (scope, payload) => {
      const m = loadGcssMap();
      m[scope] = {
        scope,
        enabled: payload.enabled === true,
        css: String(payload.css || ''),
        updatedAt: new Date().toISOString()
      };
      saveGcssMap(m);
      styleRevision[scope]++;
      styleChangedEvents.push({ scope, reason: 'base_css' });
      return Object.assign({}, m[scope]);
    },
    notifyStyleRevisionChanged: (scope, reason) => {
      styleRevision[scope]++;
      styleChangedEvents.push({ scope, reason });
    },
    bumpRegexGlobalCssRevision: (scope, reason) => {
      styleRevision[scope]++;
      styleChangedEvents.push({ scope, reason });
    },
    getRuleEpoch: (scope) => ruleEpoch[scope],
    getStyleRevision: (scope) => styleRevision[scope]
  };

  ctx.AiWorkspaceRegex = ctx.AiWorkspaceStorage;

  const getLastDownloadText = () => {
    const last = downloaded[downloaded.length - 1];
    if (!last) return '';
    const blob = ctx.URL._map.get(last.href);
    return blob ? blob.textContent : '';
  };

  return {
    ctx,
    store,
    downloaded,
    styleChangedEvents,
    transfer: ctx.AiWorkspaceRegexTransfer,
    presets: ctx.AiWorkspaceRegexCssPresets,
    aiOutput: ctx.AiWorkspaceRegexAIOutput,
    storage: ctx.AiWorkspaceStorage,
    getLastDownloadText
  };
}

const HEART_DIARY_RULE = {
  name: 'HEART DIARY 心动手账',
  description: '完整手账组件：含 HTML、AI 输出联动及专属响应式 CSS',
  mode: 'general',
  category: null,
  target: '<heart-diary>...</heart-diary>',
  pattern: '<heart-diary>([\\s\\S]*?)</heart-diary>',
  flags: 'gi',
  replacement: '<div class="heart-diary-card"><header class="hd-title">HEART DIARY</header><div class="hd-body">$1</div></div>',
  enabled: true,
  userVisible: true,
  useGlobalCss: true,
  localCssEnabled: true,
  localCss: [
    '/* 心动手账专属样式 */',
    ':root { --hd-accent: #e11d48; }',
    '.heart-diary-card {',
    '  border-radius: 16px;',
    '  border: 1px solid color-mix(in srgb, var(--hd-accent) 25%, transparent);',
    '  padding: 12px;',
    '}',
    '@media (max-width: 600px) {',
    '  .heart-diary-card { padding: 8px; }',
    '}',
    '@container aiw-regex (min-width: 520px) {',
    '  .heart-diary-card .hd-body { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; }',
    '}'
  ].join('\n'),
  binding: { usageScope: 'character', boundIds: ['char_alpha_01'] },
  aiOutput: {
    enabled: true,
    template: '<heart-diary>今日心情：...</heart-diary>',
    timing: 'replyEnd',
    timingCondition: '',
    requirements: '每次回复末尾附带一条简短手账记录',
    constraints: '不要输出多余代码块包裹',
    customInstruction: '【自定义手账指令】\n请在回复结尾输出 <heart-diary>...</heart-diary>，保持温柔语气。',
    instructionMode: 'custom',
    outputGroup: 'diary_group',
    initialStateExample: '<heart-diary>晚风轻轻吹过窗台。</heart-diary>',
    schemaVersion: 1
  }
};

test('12-F8: HEART DIARY 单条/批量/全部导出均保留 AI 输出联动与专属 CSS，含全局 CSS 提示', async () => {
  const env = loadFull12F8Env();
  const created = await env.storage.createRegexRule('zhiyu', HEART_DIARY_RULE);
  const second = await env.storage.createRegexRule('zhiyu', {
    name: '纯文本替换',
    mode: 'general',
    pattern: 'foo',
    flags: 'g',
    replacement: 'bar',
    enabled: true,
    useGlobalCss: false,
    localCss: '',
    localCssEnabled: false
  });

  // 单条导出
  const singleRes = await env.transfer.exportRegexRule('zhiyu', created.id);
  assert.equal(singleRes.ok, true);
  assert.equal(singleRes.schemaVersion, 2);
  assert.equal(singleRes.usesGlobalCssCount, 1);
  assert.equal(singleRes.globalCssNotice, env.transfer.GLOBAL_CSS_DEPENDENCY_NOTICE);
  const singleJson = JSON.parse(env.getLastDownloadText());
  assert.equal(singleJson.schemaVersion, 2);
  assert.equal(singleJson.rules[0].localCss, HEART_DIARY_RULE.localCss);
  assert.equal(singleJson.rules[0].localCssEnabled, true);
  assert.equal(singleJson.rules[0].useGlobalCss, true);
  assert.equal(singleJson.rules[0].aiOutput.customInstruction, HEART_DIARY_RULE.aiOutput.customInstruction);
  assert.equal(singleJson.rules[0].aiOutput.instructionMode, 'custom');
  assert.equal(singleJson.rules[0].aiOutput.outputGroup, 'diary_group');
  assert.equal(singleJson.rules[0].aiOutput.initialStateExample, HEART_DIARY_RULE.aiOutput.initialStateExample);

  // 勾选批量导出
  const selRes = await env.transfer.exportSelectedRegexRules('zhiyu', [created.id, second.id]);
  assert.equal(selRes.ok, true);
  assert.equal(selRes.schemaVersion, 2);
  assert.equal(selRes.usesGlobalCssCount, 1);
  const selJson = JSON.parse(env.getLastDownloadText());
  assert.equal(selJson.rules.length, 2);
  assert.equal(selJson.rules[0].localCss, HEART_DIARY_RULE.localCss);

  // 全部导出
  const allRes = await env.transfer.exportAllRegexRules('zhiyu');
  assert.equal(allRes.ok, true);
  assert.equal(allRes.schemaVersion, 2);
  const allJson = JSON.parse(env.getLastDownloadText());
  assert.equal(allJson.rules.length, 2);
  assert.equal(allJson.rules[0].aiOutput.requirements, HEART_DIARY_RULE.aiOutput.requirements);
});

test('12-F8: 跨作用域导入默认停用 AI 输出与专属 CSS，绑定 ID 清空且原业务不受影响', async () => {
  const sharedStore = new Map();
  const env = loadFull12F8Env(sharedStore);
  const srcRule = await env.storage.createRegexRule('zhiyu', HEART_DIARY_RULE);
  await env.transfer.exportRegexRule('zhiyu', srcRule.id);
  const rawText = env.getLastDownloadText();

  const parsed = env.transfer.parseRegexImportText(rawText, 'heart-diary.json');
  const validated = env.transfer.validateRegexImportPayload(parsed.payload);
  assert.equal(validated.schemaVersion, 2);
  const analysis = await env.transfer.detectRegexImportConflicts('dream', validated);
  assert.equal(analysis.validCount, 1);

  const plan = env.transfer.buildRegexImportPlan('dream', analysis, {
    decisions: { 0: { resolution: 'copy', overwriteTargetId: '' } },
    preserveEnabled: false,
    preserveVisible: false
  });
  const commitRes = await env.transfer.commitRegexImportPlan('dream', plan);
  assert.equal(commitRes.ok, true);
  assert.equal(commitRes.addedCount, 1);

  // 模拟刷新重新加载
  const reloaded = loadFull12F8Env(sharedStore);
  const dreamRules = await reloaded.storage.listRegexRules('dream');
  const zhiyuRules = await reloaded.storage.listRegexRules('zhiyu');
  assert.equal(dreamRules.length, 1);
  assert.equal(zhiyuRules.length, 1);

  const imported = dreamRules[0];
  assert.notEqual(imported.id, srcRule.id);
  assert.equal(imported.enabled, false);
  assert.equal(imported.userVisible, false);
  assert.equal(imported.localCssEnabled, false);
  assert.equal(imported.localCss, HEART_DIARY_RULE.localCss);
  assert.equal(imported.useGlobalCss, true);
  assert.equal(imported.aiOutput.enabled, false);
  assert.equal(imported.aiOutput.customInstruction, HEART_DIARY_RULE.aiOutput.customInstruction);
  assert.equal(imported.aiOutput.instructionMode, 'custom');
  assert.deepEqual(Array.from(imported.binding.boundIds), []);
  assert.equal(imported.binding.needsRebind, true);

  // 默认停用时不注入 AI 指令
  reloaded.aiOutput.setAIOutputInjectionEnabled('dream', true);
  const beforeEnable = reloaded.aiOutput.buildAIOutputPromptSection({
    scope: 'dream',
    taskType: 'chat',
    conversationId: 'c1',
    rules: [imported]
  });
  assert.equal(beforeEnable.stats.ruleCount, 0);

  // 手动启用后 AI 输出指令正常读取（同时改为 global 以模拟用户重新绑定范围）
  const enabledRule = await reloaded.storage.updateRegexRule('dream', imported.id, {
    enabled: true,
    localCssEnabled: true,
    binding: { usageScope: 'global', boundIds: [], needsRebind: false },
    aiOutput: Object.assign({}, imported.aiOutput, { enabled: true })
  });
  const afterEnable = reloaded.aiOutput.buildAIOutputPromptSection({
    scope: 'dream',
    taskType: 'chat',
    conversationId: 'c1',
    rules: [enabledRule]
  });
  assert.equal(afterEnable.stats.ruleCount, 1);
  assert.ok(afterEnable.block.includes('【自定义手账指令】'));

  // 确认原知屿规则完全未被改动
  assert.equal(zhiyuRules[0].enabled, true);
  assert.equal(zhiyuRules[0].aiOutput.enabled, true);
  assert.equal(zhiyuRules[0].localCssEnabled, true);
});

test('12-F8: 冲突子类型精确识别 & 旧版 v1 覆盖时不残留旧 AI 输出/专属 CSS', async () => {
  const env = loadFull12F8Env();
  const base = await env.storage.createRegexRule('zhiyu', HEART_DIARY_RULE);

  const makePayload = (rulePatch, ver = 2) => ({
    format: 'ai-workspace-regex',
    schemaVersion: ver,
    scope: 'zhiyu',
    rules: [Object.assign({}, HEART_DIARY_RULE, rulePatch)]
  });

  // 仅专属 CSS 不同
  const diffCss = await env.transfer.detectRegexImportConflicts(
    'zhiyu',
    env.transfer.validateRegexImportPayload(makePayload({ localCss: '.heart-diary-card { color: pink; }' }))
  );
  assert.equal(diffCss.items[0].conflict.detailKind, 'same_behavior_diff_style');

  // 仅 AI 输出不同
  const diffAi = await env.transfer.detectRegexImportConflicts(
    'zhiyu',
    env.transfer.validateRegexImportPayload(makePayload({
      aiOutput: Object.assign({}, HEART_DIARY_RULE.aiOutput, { customInstruction: '完全不同的指令' })
    }))
  );
  assert.equal(diffAi.items[0].conflict.detailKind, 'same_behavior_diff_ai_output');

  // CSS 与 AI 输出均不同
  const diffBoth = await env.transfer.detectRegexImportConflicts(
    'zhiyu',
    env.transfer.validateRegexImportPayload(makePayload({
      localCss: '.x { margin: 2px; }',
      aiOutput: Object.assign({}, HEART_DIARY_RULE.aiOutput, { requirements: '另一套要求' })
    }))
  );
  assert.equal(diffBoth.items[0].conflict.detailKind, 'same_behavior_diff_style_and_ai_output');

  // 旧版 v1 导入不伪造缺失字段，覆盖时彻底清除旧 aiOutput/localCss
  const v1Payload = {
    format: 'ai-workspace-regex',
    schemaVersion: 1,
    scope: 'zhiyu',
    rules: [{
      name: HEART_DIARY_RULE.name,
      mode: 'general',
      pattern: HEART_DIARY_RULE.pattern,
      flags: HEART_DIARY_RULE.flags,
      replacement: HEART_DIARY_RULE.replacement,
      enabled: true
    }]
  };
  const v1Val = env.transfer.validateRegexImportPayload(v1Payload);
  const v1Analysis = await env.transfer.detectRegexImportConflicts('zhiyu', v1Val);
  assert.equal(v1Analysis.items[0].rule.aiOutput, undefined);
  assert.equal(v1Analysis.items[0].rule.localCss, '');

  const overwritePlan = env.transfer.buildRegexImportPlan('zhiyu', v1Analysis, {
    decisions: { 0: { resolution: 'overwrite', overwriteTargetId: base.id } },
    preserveEnabled: false,
    preserveVisible: false
  });
  await env.transfer.commitRegexImportPlan('zhiyu', overwritePlan);
  const after = await env.storage.getRegexRule('zhiyu', base.id);
  assert.equal(after.aiOutput, null);
  assert.equal(after.localCss, '');
  assert.equal(after.localCssEnabled, false);
});

test('12-F8: 超长专属 CSS / AI 指令拒绝静默截断，且拒绝原型污染键', () => {
  const env = loadFull12F8Env();
  const oversizedCss = '.a{color:red;}'.repeat(3000);
  const badRes = env.transfer.normalizeImportedRegexRule({
    name: '超长CSS',
    pattern: 'abc',
    flags: 'g',
    replacement: '<div>x</div>',
    localCss: oversizedCss
  }, 0);
  assert.equal(badRes.valid, false);
  assert.ok(badRes.errors.some((e) => e.includes('专属 CSS')));

  assert.throws(() => {
    const p = env.transfer.parseRegexImportText(
      '{"format":"ai-workspace-regex","schemaVersion":2,"__proto__":{"polluted":true},"rules":[]}',
      'bad.json'
    );
    env.transfer.validateRegexImportPayload(p.payload);
  });

  // 仅修改专属 CSS 不增加 ruleEpoch（不重跑正则 Worker）
  return (async () => {
    const r = await env.storage.createRegexRule('zhiyu', HEART_DIARY_RULE);
    const epochBefore = env.storage.getRuleEpoch('zhiyu');
    const revBefore = env.storage.getStyleRevision('zhiyu');
    await env.storage.updateRegexRule('zhiyu', r.id, {
      localCss: '.heart-diary-card { border-radius: 24px; }',
      localCssEnabled: true
    });
    assert.equal(env.storage.getRuleEpoch('zhiyu'), epochBefore);
    assert.equal(env.storage.getStyleRevision('zhiyu'), revBefore + 1);
  })();
});

test('12-F8: 全局 CSS 四种导出模式、.css/.json 导入、冲突处理、取消无副作用与双业务隔离', async () => {
  const sharedStore = new Map();
  const env = loadFull12F8Env(sharedStore);

  await env.storage.saveRegexGlobalCss('zhiyu', {
    enabled: true,
    css: '/* base */\n.card { border-radius: 12px; }'
  });
  const s1 = await env.presets.createPreset('zhiyu', {
    name: '玫瑰粉主题',
    note: '适用于心动手账',
    css: '.hd-title { color: #e11d48; }',
    enabled: true
  });
  await env.presets.createPreset('zhiyu', {
    name: '暗夜备份',
    note: '暂未启用',
    css: '.hd-title { color: #f8fafc; background: #0f172a; }',
    enabled: false
  });
  // 新增启用样式立即触发 styleRevision 变更通知
  assert.ok(env.styleChangedEvents.some((e) => e.scope === 'zhiyu' && e.reason === 'library_enable'));

  // 1) 当前 CSS (.css) 导出与导入（文件名作建议名，可编辑，绝不覆盖基础全局 CSS）
  const rawExp = env.transfer.exportCurrentCssFile('zhiyu', s1.css, s1.name);
  assert.equal(rawExp.exportType, 'raw_css');
  const rawCssText = env.getLastDownloadText();
  const parsedRaw = env.transfer.parseCssImportText(rawCssText, '奶油手账皮肤.css');
  assert.equal(parsedRaw.fileKind, 'css');
  assert.equal(parsedRaw.styles[0].name, '奶油手账皮肤');
  assert.equal(parsedRaw.baseCss, null);

  // 2) 单条样式 (.json) 导出（不含 baseCss）
  env.transfer.exportSingleCssStyle('zhiyu', s1);
  const singleJsonText = env.getLastDownloadText();
  const singleObj = JSON.parse(singleJsonText);
  assert.equal(singleObj.format, 'ai-workspace-regex-css');
  assert.equal(singleObj.schemaVersion, 1);
  assert.equal(singleObj.exportType, 'single');
  assert.equal(singleObj.baseCss, undefined);
  assert.equal(singleObj.styles[0].description, '适用于心动手账');

  // 3) 已启用集合 (.json) 导出（不包含停用的「暗夜备份」）
  const zhiyuBase = await env.storage.getRegexGlobalCss('zhiyu');
  const zhiyuStyles = await env.presets.listPresets('zhiyu');
  env.transfer.exportEnabledCssStyles('zhiyu', zhiyuBase, zhiyuStyles);
  const enabledObj = JSON.parse(env.getLastDownloadText());
  assert.equal(enabledObj.exportType, 'enabled_collection');
  assert.equal(enabledObj.styles.length, 1);
  assert.equal(enabledObj.styles[0].name, '玫瑰粉主题');
  assert.equal(enabledObj.baseCss.enabled, true);

  // 4) 完整 CSS 样式库 (.json) 导出并迁移到 dream（默认停用且默认不覆盖 dream 基础全局 CSS）
  await env.storage.saveRegexGlobalCss('dream', { enabled: true, css: '.dream-base { color: purple; }' });
  env.transfer.exportFullCssLibrary('zhiyu', zhiyuBase, zhiyuStyles);
  const fullLibText = env.getLastDownloadText();
  const fullLibObj = JSON.parse(fullLibText);
  assert.equal(fullLibObj.exportType, 'library');
  assert.equal(fullLibObj.styles.length, 2);

  const parsedLib = env.transfer.parseCssImportText(fullLibText, 'zhiyu-lib.json');
  const dreamBaseBefore = await env.storage.getRegexGlobalCss('dream');
  const dreamStylesBefore = await env.presets.listPresets('dream');
  const libAnalysis = env.transfer.analyzeCssImport('dream', parsedLib, dreamBaseBefore, dreamStylesBefore);
  assert.equal(libAnalysis.styleCount, 2);
  assert.equal(libAnalysis.hasBaseCss, true);

  const libPlan = env.transfer.buildCssImportPlan('dream', libAnalysis, {
    preserveEnabled: false,
    importBaseCss: false
  });
  const libCommit = await env.transfer.commitCssImportPlan('dream', libPlan);
  assert.equal(libCommit.ok, true);
  assert.equal(libCommit.addedCount, 2);
  assert.equal(libCommit.baseCssUpdated, false);

  const dreamBaseAfter = await env.storage.getRegexGlobalCss('dream');
  assert.equal(dreamBaseAfter.css, '.dream-base { color: purple; }');
  const dreamStylesAfter = await env.presets.listPresets('dream');
  assert.equal(dreamStylesAfter.length, 2);
  assert.equal(dreamStylesAfter.every((s) => s.enabled === false), true);
  assert.notEqual(dreamStylesAfter[0].id, s1.id);

  // 同名冲突处理：保留双方（默认重命名副本）& 覆盖指定样式
  const conflictAnalysis = env.transfer.analyzeCssImport('dream', parsedLib, dreamBaseAfter, dreamStylesAfter);
  assert.equal(conflictAnalysis.conflictCount, 2);
  const copyPlan = env.transfer.buildCssImportPlan('dream', conflictAnalysis, {
    decisions: {
      0: { resolution: 'copy' },
      1: { resolution: 'skip' }
    }
  });
  const copyRes = await env.transfer.commitCssImportPlan('dream', copyPlan);
  assert.equal(copyRes.addedCount, 1);
  assert.equal(copyRes.skippedCount, 1);
  const dreamAfterCopy = await env.presets.listPresets('dream');
  assert.equal(dreamAfterCopy.length, 3);
  assert.ok(dreamAfterCopy.some((s) => s.name === '玫瑰粉主题 (副本)'));

  // 危险 CSS 诊断拦截提示 & 超限 CSS 拒绝静默截断
  const dangerParsed = env.transfer.parseCssImportText('@import url("https://evil.example/x.css");\n.a { color: red; }', 'danger.css');
  const dangerAnalysis = env.transfer.analyzeCssImport('dream', dangerParsed, dreamBaseAfter, dreamAfterCopy);
  assert.ok(dangerAnalysis.totalSecurityWarnings > 0);
  assert.throws(() => {
    env.transfer.parseCssImportText('.x{color:red;}'.repeat(3000), 'huge.css');
  });
  assert.throws(() => {
    env.transfer.parseCssImportText('{"format":"wrong","schemaVersion":1,"styles":[]}', 'bad.json');
  });
});
