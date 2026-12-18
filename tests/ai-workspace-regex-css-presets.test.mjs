import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

function loadCssPresetsEnv(sharedStorageMap) {
  const store = sharedStorageMap || new Map();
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
    localStorage: {
      getItem: (k) => (store.has(k) ? store.get(k) : null),
      setItem: (k, v) => store.set(k, String(v))
    }
  };
  ctx.window = ctx;
  ctx.globalThis = ctx;
  vm.createContext(ctx);
  const code = fs.readFileSync(new URL('../js/ai-workspace-regex-css-presets.js', import.meta.url), 'utf8');
  vm.runInContext(code, ctx, { filename: 'ai-workspace-regex-css-presets.js' });
  return { api: ctx.AiWorkspaceRegexCssPresets, store };
}

test('10.4-A: CSS 预设增删改查、同名双业务隔离与刷新持久化', async () => {
  const sharedStore = new Map();
  const { api } = loadCssPresetsEnv(sharedStore);

  const z1 = await api.createPreset('zhiyu', { name: '默认主题', css: '.phone-shell { padding: 8px; }' });
  const d1 = await api.createPreset('dream', { name: '默认主题', css: '.status-bar { padding: 14px; }' });

  assert.notEqual(z1.id, d1.id);
  assert.equal((await api.listPresets('zhiyu')).length, 1);
  assert.equal((await api.listPresets('dream')).length, 1);

  // 保存修改仅影响目标预设
  const zSaved = await api.savePreset('zhiyu', z1.id, { css: '.phone-shell { padding: 16px; }' });
  assert.equal(zSaved.css, '.phone-shell { padding: 16px; }');
  assert.equal((await api.listPresets('dream'))[0].css, '.status-bar { padding: 14px; }');

  // 重命名保留 ID 与 CSS
  const zRenamed = await api.renamePreset('zhiyu', z1.id, '奶油主题');
  assert.equal(zRenamed.id, z1.id);
  assert.equal(zRenamed.name, '奶油主题');
  assert.equal(zRenamed.css, '.phone-shell { padding: 16px; }');

  // 模拟页面刷新：重新加载模块并读取同一 localStorage
  const reloaded = loadCssPresetsEnv(sharedStore).api;
  const afterReload = await reloaded.listPresets('zhiyu');
  assert.equal(afterReload.length, 1);
  assert.equal(afterReload[0].name, '奶油主题');

  // 删除仅删除预设并清理 active 指针
  const delOk = await reloaded.deletePreset('zhiyu', z1.id);
  assert.equal(delOk, true);
  assert.equal((await reloaded.listPresets('zhiyu')).length, 0);
  assert.equal(await reloaded.getActivePresetId('zhiyu'), '');
  assert.equal((await reloaded.listPresets('dream')).length, 1);
});

test('10.4-A: 草稿未保存状态区分与光标插入不覆盖已有 CSS', () => {
  const { api } = loadCssPresetsEnv();
  const st = api.computeDraftStatus({
    draftCss: '.a { color: red; }',
    selectedPreset: { css: '.a { color: blue; }' },
    activeGlobalCss: '.a { color: red; }'
  });
  assert.equal(st.dirtyVsPreset, true);
  assert.equal(st.differsFromActiveGlobal, false);

  const ta = { value: '.a {}\n.b {}', selectionStart: 6, selectionEnd: 6, setSelectionRange(s, e) { this.selectionStart = s; this.selectionEnd = e; } };
  const next = api.insertTextAtCursor(ta, '.mid {}\n');
  assert.equal(next, '.a {}\n.mid {}\n.b {}');
});

test('10.4-A: 静态安全提取自定义类名、合并重复来源、识别动态类名与忽略恶意 HTML', () => {
  const { api } = loadCssPresetsEnv();
  const rules = [
    {
      id: 'r1',
      scope: 'zhiyu',
      name: '手机壳',
      enabled: true,
      replacement: '<div class="phone-shell bubble-$1" onclick="alert(1)"><script>evil()</script><span class="msg-text">hi</span></div>'
    },
    {
      id: 'r2',
      scope: 'zhiyu',
      name: '聊天框',
      enabled: false,
      replacement: '<div class="phone-shell"><p class="msg-text">yo</p></div>'
    },
    {
      id: 'r3',
      scope: 'dream',
      name: '织梦不应混入',
      enabled: true,
      replacement: '<div class="dream-only">x</div>'
    }
  ];

  const extracted = api.extractCustomClassesFromRules('zhiyu', rules);
  const keys = extracted.map((e) => e.key);
  assert.ok(keys.includes('.phone-shell'));
  assert.ok(keys.includes('.msg-text'));
  assert.ok(keys.includes('bubble-$1'));
  assert.ok(!keys.includes('.dream-only'));

  const ps = extracted.find((e) => e.key === '.phone-shell');
  assert.equal(ps.ruleCount, 2);
  assert.equal(ps.isDynamic, false);

  const dyn = extracted.find((e) => e.key === 'bubble-$1');
  assert.equal(dyn.isDynamic, true);
  assert.equal(dyn.copyValue, '');
});

test('10.4-A: 参考手册仅包含真实源码类名/变量并支持搜索', () => {
  const { api } = loadCssPresetsEnv();
  const previewSrc = fs.readFileSync(new URL('../js/ai-workspace-regex-preview.js', import.meta.url), 'utf8');

  for (const item of api.REFERENCE_COMPONENT_CLASSES) {
    const bareClass = item.key.slice(1);
    assert.ok(previewSrc.includes(bareClass), `类名 ${bareClass} 未在 preview 源码中找到`);
  }
  for (const item of api.REFERENCE_CSS_VARIABLES) {
    assert.ok(previewSrc.includes(item.key), `变量 ${item.key} 未在 preview 源码中找到`);
  }

  const hits = api.searchReferenceEntries(api.REFERENCE_CSS_VARIABLES, '背景');
  assert.ok(hits.length >= 1);
});
