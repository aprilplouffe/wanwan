import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const aoSrc = fs.readFileSync('js/ai-workspace-regex-ai-output.js', 'utf8');
const aiSrc = fs.readFileSync('js/ai-workspace-ai.js', 'utf8');

function loadEnv() {
  const capturedFetches = [];
  const ctx = {
    console,
    setTimeout,
    clearTimeout,
    AbortController,
    TextDecoder,
    fetch: async (url, init) => {
      capturedFetches.push({ url, init, body: JSON.parse(init.body) });
      return {
        ok: true,
        status: 200,
        headers: { get: () => 'text/event-stream' },
        body: {
          getReader: () => {
            let done = false;
            return {
              read: async () => {
                if (done) return { done: true };
                done = true;
                const chunk = 'data: {"choices":[{"delta":{"content":"你好！\\n[ZHIYU_TEST]"}}]}\n\ndata: [DONE]\n\n';
                return { done: false, value: new TextEncoder().encode(chunk) };
              }
            };
          }
        }
      };
    }
  };
  ctx.window = ctx;
  ctx.globalThis = ctx;
  vm.runInNewContext(aoSrc, ctx);
  vm.runInNewContext(aiSrc, ctx);
  return {
    ao: ctx.AiWorkspaceRegexAIOutput,
    ai: ctx.AiWorkspaceAI,
    capturedFetches
  };
}

test('11-F2 知屿与织梦正式默认启用（无需隐藏控制台开关）且严格隔离', () => {
  const { ao } = loadEnv();
  assert.equal(ao.isAIOutputInjectionEnabled('zhiyu'), true);
  assert.equal(ao.isAIOutputInjectionEnabled('dream'), true);

  const zhiyuRule = {
    id: 'zr1',
    scope: 'zhiyu',
    name: '知屿 AI 联动测试',
    enabled: true,
    userVisible: false,
    pattern: '\\[ZHIYU_TEST\\]',
    flags: 'g',
    replacement: '【知屿 AI 输出联动成功】',
    aiOutput: {
      enabled: true,
      instructionMode: 'custom',
      customInstruction: '每次完成正常聊天回复后，另起一行输出固定标记 [ZHIYU_TEST]，且仅输出一次该标记。'
    }
  };
  const dreamRule = {
    id: 'dr1',
    scope: 'dream',
    name: '织梦 AI 联动测试',
    enabled: true,
    userVisible: false,
    pattern: '\\[DREAM_TEST\\]',
    flags: 'g',
    replacement: '【织梦 AI 输出联动成功】',
    aiOutput: {
      enabled: true,
      instructionMode: 'custom',
      customInstruction: '每次完成当前正式剧情回复后，另起一行输出固定标记 [DREAM_TEST]，且仅输出一次该标记。'
    }
  };

  const zBuilt = ao.collectEffectiveRegexOutputInstructions({
    scope: 'zhiyu',
    taskType: 'chat',
    rules: [zhiyuRule, dreamRule]
  });
  assert.ok(zBuilt.block.includes('[ZHIYU_TEST]'), 'zhiyu must include [ZHIYU_TEST]');
  assert.ok(!zBuilt.block.includes('[DREAM_TEST]'), 'zhiyu must NOT include [DREAM_TEST]');
  assert.deepEqual(Array.from(zBuilt.stats.ruleIds), ['zr1']);

  const dBuilt = ao.collectEffectiveRegexOutputInstructions({
    scope: 'dream',
    taskType: 'story',
    rules: [zhiyuRule, dreamRule]
  });
  assert.ok(dBuilt.block.includes('[DREAM_TEST]'), 'dream must include [DREAM_TEST]');
  assert.ok(!dBuilt.block.includes('[ZHIYU_TEST]'), 'dream must NOT include [ZHIYU_TEST]');
  assert.deepEqual(Array.from(dBuilt.stats.ruleIds), ['dr1']);
});

test('11-F2 模拟 API 端到端：联动指令真实进入序列化后的 body.messages', async () => {
  const { ao, ai, capturedFetches } = loadEnv();
  const zBuilt = ao.collectEffectiveRegexOutputInstructions({
    scope: 'zhiyu',
    taskType: 'chat',
    rules: [{
      id: 'zr1',
      scope: 'zhiyu',
      name: '知屿 AI 联动测试',
      enabled: true,
      userVisible: false,
      pattern: '\\[ZHIYU_TEST\\]',
      flags: 'g',
      replacement: '【知屿 AI 输出联动成功】',
      aiOutput: {
        enabled: true,
        instructionMode: 'custom',
        customInstruction: '每次完成正常聊天回复后，另起一行输出固定标记 [ZHIYU_TEST]，且仅输出一次该标记。'
      }
    }]
  });

  const messages = ai.composeMessages({
    userContent: '你好',
    regexAIOutputSection: zBuilt.block
  });

  const userMsg = messages.find(m => m.role === 'user');
  assert.equal(userMsg.content, '你好', 'user message must stay untouched');
  const sysWithMarker = messages.find(m => m.role === 'system' && m.content.includes('[ZHIYU_TEST]'));
  assert.ok(sysWithMarker, 'system message must contain linkage instruction');

  await ai.streamChatCompletion({
    apiConfig: { url: 'https://example.invalid/v1', key: 'sk-test-mock', model: 'mock-model' },
    messages,
    onDelta: () => {}
  });

  assert.equal(capturedFetches.length, 1);
  const serialized = JSON.stringify(capturedFetches[0].body.messages);
  assert.ok(serialized.includes('[ZHIYU_TEST]'), 'serialized HTTP request must contain [ZHIYU_TEST]');
});

test('11-F2 修改指令即时失效缓存、关闭联动/停用规则立即移除、内部任务严格排除', () => {
  const { ao } = loadEnv();
  const baseRule = {
    id: 'r_edit',
    scope: 'zhiyu',
    name: '动态测试',
    enabled: true,
    pattern: '\\[V1\\]',
    aiOutput: {
      enabled: true,
      instructionMode: 'custom',
      customInstruction: 'OUTPUT_V1',
      revision: 1
    }
  };

  const first = ao.buildAIOutputPromptSection({ scope: 'zhiyu', taskType: 'chat', rules: [baseRule] });
  assert.ok(first.block.includes('OUTPUT_V1'));

  // Same revision number, edited customInstruction -> must NOT return stale cache
  const editedRule = {
    ...baseRule,
    aiOutput: { ...baseRule.aiOutput, customInstruction: 'OUTPUT_V2' }
  };
  const second = ao.buildAIOutputPromptSection({ scope: 'zhiyu', taskType: 'chat', rules: [editedRule] });
  assert.ok(second.block.includes('OUTPUT_V2'), 'cache fingerprint must reflect instruction edit');
  assert.ok(!second.block.includes('OUTPUT_V1'));

  // Disable aiOutput -> empty
  const disabledAo = { ...editedRule, aiOutput: { ...editedRule.aiOutput, enabled: false } };
  assert.equal(ao.buildAIOutputPromptSection({ scope: 'zhiyu', taskType: 'chat', rules: [disabledAo] }).block, '');

  // Disable rule -> empty
  const disabledRule = { ...editedRule, enabled: false };
  assert.equal(ao.buildAIOutputPromptSection({ scope: 'zhiyu', taskType: 'chat', rules: [disabledRule] }).block, '');

  // Internal tasks excluded
  for (const taskType of ['condense', 'summary', 'memory_extract', 'memory', 'internal']) {
    const res = ao.buildAIOutputPromptSection({ scope: 'dream', taskType, rules: [{ ...editedRule, scope: 'dream' }] });
    assert.equal(res.block, '', `${taskType} must not receive regex output instructions`);
    assert.equal(res.stats.skippedByTask, true);
  }
});

test('11-F2 运行诊断不泄露 API 密钥或原始聊天正文', () => {
  const { ao } = loadEnv();
  const rec = ao.recordLastRequestDiagnostic('zhiyu', {
    requestType: 'chat',
    ruleIds: ['zr1'],
    instructionCount: 1,
    totalChars: 88,
    injected: true,
    reason: 'injected'
  });
  const got = ao.getLastRequestDiagnostic('zhiyu');
  assert.equal(got.injected, true);
  assert.equal(got.instructionCount, 1);
  assert.equal(got.totalChars, 88);
  assert.deepEqual(Array.from(got.ruleIds), ['zr1']);
  assert.equal(ao.getLastRequestDiagnostic('dream'), null, 'diagnostics must be isolated per scope');
  assert.ok(!JSON.stringify(rec).includes('apiKey'));
});
