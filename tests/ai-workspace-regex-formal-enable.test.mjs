import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

function loadRendererAndAIOutput() {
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
    Error
  };
  ctx.window = ctx;
  ctx.globalThis = ctx;
  vm.createContext(ctx);
  vm.runInContext(fs.readFileSync(new URL('../js/ai-workspace-regex-renderer.js', import.meta.url), 'utf8'), ctx);
  vm.runInContext(fs.readFileSync(new URL('../js/ai-workspace-regex-ai-output.js', import.meta.url), 'utf8'), ctx);
  return ctx;
}

test('正式聊天正则默认开启且双业务开关严格隔离', () => {
  const env = loadRendererAndAIOutput();
  const rnd = env.AiWorkspaceRegexRenderer;

  assert.equal(rnd.isScopeRenderEnabled('zhiyu'), true);
  assert.equal(rnd.isScopeRenderEnabled('dream'), true);
  assert.equal(rnd.isScopeRenderEnabled('other'), false);
  assert.equal(rnd.isScopeRenderEnabled(''), false);

  // 暂停知屿不影响织梦
  rnd.setScopeRenderEnabled('zhiyu', false);
  assert.equal(rnd.isScopeRenderEnabled('zhiyu'), false);
  assert.equal(rnd.isScopeRenderEnabled('dream'), true);

  // 11-F2：AI 输出联动已正式启用（双业务独立控制）
  assert.equal(env.AiWorkspaceRegexAIOutput.isAIOutputInjectionEnabled('zhiyu'), true);
  assert.equal(env.AiWorkspaceRegexAIOutput.isAIOutputInjectionEnabled('dream'), true);
});

test('最小接入规则筛选：无需 AI 输出联动、用户可见性或全局 CSS 即可生效', () => {
  const env = loadRendererAndAIOutput();
  const ao = env.AiWorkspaceRegexAIOutput;

  const sampleRule = (scope) => ({
    id: 'test_' + scope,
    name: '正式聊天接入测试',
    scope,
    mode: 'general',
    pattern: '测试文本',
    flags: 'g',
    replacement: '【正则已生效】',
    enabled: true,
    userVisible: false,
    order: 0
  });

  const zRes = ao.resolveEffectiveRegexRules({
    scope: 'zhiyu',
    rules: [sampleRule('zhiyu'), sampleRule('dream')],
    messageType: 'aiReply'
  });
  assert.equal(zRes.effectiveRules.length, 1);
  assert.equal(zRes.effectiveRules[0].scope, 'zhiyu');

  const dRes = ao.resolveEffectiveRegexRules({
    scope: 'dream',
    rules: [sampleRule('zhiyu'), sampleRule('dream')],
    messageType: 'aiReply'
  });
  assert.equal(dRes.effectiveRules.length, 1);
  assert.equal(dRes.effectiveRules[0].scope, 'dream');

  const input = '这是一段测试文本。';
  const output = input.replace(new RegExp(zRes.effectiveRules[0].pattern, zRes.effectiveRules[0].flags), zRes.effectiveRules[0].replacement);
  assert.equal(output, '这是一段【正则已生效】。');
});
