import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const settingsSrc = fs.readFileSync('js/ai-workspace-settings.js', 'utf8');
const aiOutputSrc = fs.readFileSync('js/ai-workspace-regex-ai-output.js', 'utf8');
const workspaceSrc = fs.readFileSync('js/ai-workspace.js', 'utf8');
const indexHtml = fs.readFileSync('index.html', 'utf8');

function loadAIOutputModule() {
  const ctx = { console };
  ctx.window = ctx;
  ctx.globalThis = ctx;
  vm.runInNewContext(aiOutputSrc, ctx);
  return ctx.AiWorkspaceRegexAIOutput;
}

test('11-F1 编辑器弹窗包含默认折叠的「AI 输出联动」区域且位置正确', () => {
  const captureIdx = settingsSrc.indexOf('data-re="capture-panel"');
  const aoIdx = settingsSrc.indexOf('data-re="ao-panel"');
  const switchIdx = settingsSrc.indexOf('class="aiw-regex-switch-list"');
  const saveIdx = settingsSrc.indexOf('data-re="ed-save"');

  assert.ok(captureIdx > 0, 'capture-panel must exist');
  assert.ok(aoIdx > captureIdx, 'ao-panel must be below capture-panel');
  assert.ok(switchIdx > aoIdx, 'ao-panel must be before rule enable/visibility switches');
  assert.ok(saveIdx > aoIdx, 'ao-panel must be before save button');

  assert.match(settingsSrc, /data-re="ao-body"[^>]*hidden/, 'ao-body must be collapsed by default');
});

test('11-F1 「AI 输出联动」包含全部必需控件与状态绑定', () => {
  const requiredRoles = [
    'ao-toggle',
    'ao-status-badge',
    'ao-gate-notice',
    'ao-enabled',
    'ao-template',
    'ao-use-target',
    'ao-timing',
    'ao-timing-cond',
    'ao-requirements',
    'ao-constraints',
    'ao-gen-local',
    'ao-gen-ai',
    'ao-cancel-ai',
    'ao-ai-status',
    'ao-ai-draft-box',
    'ao-ai-apply',
    'ao-ai-discard',
    'ao-instruction',
    'ao-reset-auto',
    'ao-copy',
    'ao-mode-hint',
    'ao-token-est',
    'ao-diagnostics'
  ];
  for (const role of requiredRoles) {
    assert.ok(settingsSrc.includes(`data-re="${role}"`), `Missing control data-re="${role}"`);
  }
  assert.ok(settingsSrc.includes('aiOutput: (function()'), 'save payload must include aiOutput');
  assert.ok(settingsSrc.includes('requestChatCompletion'), 'AI generator must reuse existing requestChatCompletion');
});

test('11-F1 正则列表展开详情区展示 AI 输出联动状态及查看/复制入口', () => {
  assert.ok(settingsSrc.includes('未配置 AI 输出联动'), 'must display fallback when unconfigured');
  assert.ok(settingsSrc.includes('data-regex-ao-view='), 'must have view instruction button');
  assert.ok(settingsSrc.includes('data-regex-ao-copy='), 'must have copy instruction button');
  assert.ok(settingsSrc.includes("querySelectorAll('[data-regex-ao-view]')"), 'must bind view button');
  assert.ok(settingsSrc.includes("querySelectorAll('[data-regex-ao-copy]')"), 'must bind copy button');
});

test('11-F1 index.html 已更新 settings.js 缓存版本号', () => {
  assert.ok(indexHtml.includes('js/ai-workspace-settings.js?v=2.9.24'), 'settings.js cache version should be bumped');
});

test('11-F1 / 11-F2 知屿与织梦正式请求均已接入且默认正式启用、内部任务排除', () => {
  assert.ok(workspaceSrc.includes("isAIOutputInjectionEnabled('dream')"), 'dream formal hook must exist');
  assert.ok(workspaceSrc.includes("isAIOutputInjectionEnabled('zhiyu')"), 'zhiyu formal hook must exist');

  const ao = loadAIOutputModule();
  assert.equal(ao.isAIOutputInjectionEnabled('zhiyu'), true);
  assert.equal(ao.isAIOutputInjectionEnabled('dream'), true);

  const skipped = ao.buildAIOutputPromptSection({
    scope: 'zhiyu',
    taskType: 'memory_extract',
    bypassTestFlag: true,
    rules: [{ id: 'r1', name: 'Status', enabled: true, aiOutput: { enabled: true, template: '<S>1</S>' } }]
  });
  assert.equal(skipped.block, '');
  assert.equal(skipped.stats.skippedByTask, true);
});

test('11-F1 AI 一键生成载荷严格最小化且不包含 HTML/CSS 替换代码', () => {
  const ao = loadAIOutputModule();
  const payload = ao.buildAIHelperRequestPayload(
    {
      id: 'r1',
      name: '角色状态栏',
      mode: 'tool',
      category: 'component',
      target: '<StatusBar><Mood>平静</Mood></StatusBar>',
      pattern: '<StatusBar>([\\s\\S]*?)</StatusBar>',
      replacement: '<div class="secret-html">should not be sent</div>',
      captures: [{ index: 1, fieldName: 'mood', label: '心情' }]
    },
    {
      template: '<StatusBar><Mood>平静</Mood></StatusBar>',
      timing: 'replyEnd',
      requirements: '根据剧情更新心情',
      constraints: '严格保持 XML 标签'
    }
  );
  const serialized = JSON.stringify(payload);
  assert.ok(!serialized.includes('secret-html'), 'replacement HTML must never be sent');
  assert.ok(!('replacement' in payload), 'payload must not contain replacement field');
  assert.equal(payload.ruleName, '角色状态栏');
});
