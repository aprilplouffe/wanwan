import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

function loadPhase11Env() {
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
    setTimeout,
    clearTimeout,
    TextEncoder,
    AbortController
  };
  ctx.window = ctx;
  ctx.globalThis = ctx;
  vm.createContext(ctx);

  const aiOutputCode = fs.readFileSync(new URL('../js/ai-workspace-regex-ai-output.js', import.meta.url), 'utf8');
  vm.runInContext(aiOutputCode, ctx, { filename: 'ai-workspace-regex-ai-output.js' });

  const transferCode = fs.readFileSync(new URL('../js/ai-workspace-regex-transfer.js', import.meta.url), 'utf8');
  ctx.validateRegexPattern = (pattern, flags) => {
    try {
      new RegExp(pattern, flags || 'g');
      return { valid: true };
    } catch (e) {
      return { valid: false, message: e.message };
    }
  };
  vm.runInContext(transferCode, ctx, { filename: 'ai-workspace-regex-transfer.js' });

  return ctx;
}

test('11.8 / 11-F2 默认正式启用：关闭单业务开关时才跳过该业务注入', () => {
  const env = loadPhase11Env();
  const ao = env.AiWorkspaceRegexAIOutput;
  assert.equal(ao.isAIOutputInjectionEnabled('zhiyu'), true);
  assert.equal(ao.isAIOutputInjectionEnabled('dream'), true);

  ao.setAIOutputInjectionEnabled('zhiyu', false);
  assert.equal(ao.isAIOutputInjectionEnabled('zhiyu'), false);
  assert.equal(ao.isAIOutputInjectionEnabled('dream'), true);

  const built = ao.buildAIOutputPromptSection({
    scope: 'zhiyu',
    rules: [{
      id: 'r1',
      scope: 'zhiyu',
      name: '状态栏',
      enabled: true,
      pattern: '<StatusBar>(.*?)</StatusBar>',
      aiOutput: { enabled: true, template: '<StatusBar><Mood>平静</Mood></StatusBar>' }
    }]
  });
  assert.equal(built.block, '');
  assert.equal(built.stats.skippedByFlag, true);
});

test('11.1 历史规则兼容、使用范围绑定、失效绑定不退化为全局与分支隔离', () => {
  const env = loadPhase11Env();
  const ao = env.AiWorkspaceRegexAIOutput;

  const rules = [
    { id: 'legacy', scope: 'zhiyu', name: '旧规则', enabled: true, order: 2, pattern: 'foo' },
    { id: 'charA', scope: 'zhiyu', name: '角色A专属', enabled: true, order: 1, pattern: 'bar', binding: { usageScope: 'character', boundIds: ['c_a'] } },
    { id: 'invalidBind', scope: 'zhiyu', name: '空绑定失效', enabled: true, order: 0, pattern: 'baz', binding: { usageScope: 'character', boundIds: [] } },
    { id: 'dreamGlobal', scope: 'dream', name: '织梦全局', enabled: true, order: 0, pattern: 'xyz' },
    { id: 'greetingOnly', scope: 'zhiyu', name: '仅开场白', enabled: true, order: 3, pattern: 'hi', binding: { usageScope: 'global', messageTargets: { aiReply: false, greeting: true } } }
  ];

  const res = ao.resolveEffectiveRegexRules({
    scope: 'zhiyu',
    rules,
    characterId: 'c_a',
    messageType: 'aiReply'
  });

  assert.deepEqual(Array.from(res.effectiveRules.map((r) => r.id)), ['charA', 'legacy']);
  assert.equal(res.skippedInvalidBindings.length, 1);
  assert.equal(res.skippedInvalidBindings[0].ruleId, 'invalidBind');

  // 缓存命中
  const resCached = ao.resolveEffectiveRegexRules({
    scope: 'zhiyu',
    rules,
    characterId: 'c_a',
    messageType: 'aiReply'
  });
  assert.equal(resCached.cacheHit, true);

  // 织梦分支不自动继承原剧情专属绑定
  const dreamRules = [
    { id: 'storyRule', scope: 'dream', name: '剧情专属', enabled: true, order: 0, pattern: 'p', binding: { usageScope: 'story', boundIds: ['s1'] } }
  ];
  const branchNoInherit = ao.resolveEffectiveRegexRules({
    scope: 'dream',
    rules: dreamRules,
    storyId: 's1',
    branchId: 'b1',
    inheritStoryBindings: false
  });
  assert.equal(branchNoInherit.effectiveRules.length, 0);

  const branchInherit = ao.resolveEffectiveRegexRules({
    scope: 'dream',
    rules: dreamRules,
    storyId: 's1',
    branchId: 'b1',
    inheritStoryBindings: true
  });
  assert.equal(branchInherit.effectiveRules.length, 1);
});

test('11.2 / 11.3 一致性检查、本地指令生成、Token 估算与 AI 最小化请求', async () => {
  const env = loadPhase11Env();
  const ao = env.AiWorkspaceRegexAIOutput;

  const rule = {
    id: 'r_status',
    name: '角色状态栏',
    mode: 'tool',
    category: 'component',
    pattern: '<StatusBar><Affection>(.*?)</Affection><Mood>(.*?)</Mood></StatusBar>',
    replacement: '<div class="secret-html-should-not-be-sent">CSS</div>',
    captures: [{ index: 1, fieldName: 'Affection', label: '好感度' }]
  };

  const mismatch = ao.checkTemplateConsistency(rule, {
    enabled: true,
    template: '<StatusBar><Mood>平静</Mood><Affection>20%</Affection></StatusBar>'
  });
  assert.equal(mismatch.consistent, false);
  assert.ok(mismatch.warnings.some((w) => w.includes('顺序')));

  const goodAo = {
    enabled: true,
    template: '<StatusBar>\n  <Affection>20%</Affection>\n  <Mood>平静</Mood>\n</StatusBar>',
    timing: 'replyEnd',
    requirements: '根据剧情更新状态',
    constraints: '严格保持标签名称和顺序'
  };
  const localText = ao.buildLocalInstruction(rule, goodAo);
  assert.ok(localText.includes('<StatusBar>'));
  assert.ok(localText.includes('每次 AI 回复结束时'));
  assert.ok(!localText.includes('secret-html-should-not-be-sent'));

  const tok = ao.estimateTokens(localText);
  assert.equal(tok.isEstimate, true);
  assert.ok(tok.estimatedTokens > 0);

  // 数据最小化校验
  const payload = ao.buildAIHelperRequestPayload(rule, goodAo);
  assert.equal('replacement' in payload, false);
  assert.equal('memories' in payload, false);
  assert.equal('historyMessages' in payload, false);

  // AI 生成 + 迟到结果拦截
  const genOk = await ao.generateInstructionWithAI({
    scope: 'zhiyu',
    rule,
    aiOutput: goodAo,
    requestFn: async () => JSON.stringify({
      timing: '每次回复结束时',
      requirements: '按本轮互动更新好感度',
      constraints: '严格保持 XML 标签顺序'
    })
  });
  assert.equal(genOk.ok, true);
  assert.equal(genOk.requiresUserConfirm, true);

  let resolveLate;
  const latePromise = ao.generateInstructionWithAI({
    scope: 'zhiyu',
    rule,
    aiOutput: goodAo,
    requestFn: () => new Promise((r) => { resolveLate = r; })
  });
  ao.cancelInstructionGeneration('zhiyu', rule.id);
  resolveLate(JSON.stringify({ timing: '晚到的结果' }));
  const lateRes = await latePromise;
  assert.equal(lateRes.ok, false);
  assert.equal(lateRes.code, 'STALE_RESULT');
});

test('11.4 开场白防重复初始化与安全预览', () => {
  const env = loadPhase11Env();
  const ao = env.AiWorkspaceRegexAIOutput;

  const first = ao.checkAndMarkGreetingInit('dream', 's_1', 'g_1');
  const second = ao.checkAndMarkGreetingInit('dream', 's_1', 'g_1');
  const switched = ao.checkAndMarkGreetingInit('dream', 's_1', 'g_2');
  assert.equal(first.shouldInit, true);
  assert.equal(second.shouldInit, false);
  assert.equal(switched.shouldInit, true);

  const preview = ao.processGreetingPreview({
    scope: 'zhiyu',
    greetingText: '<StatusBar><Mood>期待</Mood></StatusBar>',
    rules: [{
      id: 'g1',
      scope: 'zhiyu',
      enabled: true,
      pattern: '<StatusBar>',
      binding: { usageScope: 'global', messageTargets: { aiReply: false, greeting: true } }
    }]
  });
  assert.equal(preview.effectiveRuleCount, 1);
  assert.equal(preview.originalText, '<StatusBar><Mood>期待</Mood></StatusBar>');
});

test('11.5 / 11.6 / 11.7 / 11.8 任务隔离、去重、冲突检测、预算与会话级临时控制', () => {
  const env = loadPhase11Env();
  const ao = env.AiWorkspaceRegexAIOutput;
  ao.setAIOutputInjectionEnabled('zhiyu', true);
  ao.setAIOutputInjectionEnabled('dream', true);

  // 内部任务排除
  const condenseRes = ao.buildAIOutputPromptSection({
    scope: 'dream',
    taskType: 'condense',
    rules: [{
      id: 'd1',
      scope: 'dream',
      name: '状态栏',
      enabled: true,
      pattern: '<StatusBar>',
      aiOutput: { enabled: true, template: '<StatusBar><Mood>好</Mood></StatusBar>' }
    }]
  });
  assert.equal(condenseRes.block, '');
  assert.equal(condenseRes.stats.skippedByTask, true);

  // 去重 & 冲突检测 & 不泄露 HTML replacement
  const rules = [
    {
      id: 'grp1',
      scope: 'zhiyu',
      name: '组件头',
      enabled: true,
      order: 1,
      pattern: '<StatusBar>',
      replacement: '<style>.leak{}</style>',
      userVisible: true,
      aiOutput: { enabled: true, outputGroup: 'sb', timing: 'replyStart', template: '<StatusBar><A>1</A><B>2</B></StatusBar>' }
    },
    {
      id: 'grp2',
      scope: 'zhiyu',
      name: '组件尾',
      enabled: true,
      order: 2,
      pattern: '</StatusBar>',
      userVisible: false,
      aiOutput: { enabled: true, outputGroup: 'sb', timing: 'replyEnd', template: '<StatusBar><B>2</B><A>1</A></StatusBar>' }
    },
    {
      id: 'conflict2',
      scope: 'zhiyu',
      name: '冲突状态栏',
      enabled: true,
      order: 3,
      pattern: '<StatusBar>',
      userVisible: true,
      aiOutput: { enabled: true, timing: 'replyEnd', template: '<StatusBar><B>2</B><A>1</A></StatusBar>' }
    }
  ];

  const built = ao.buildAIOutputPromptSection({
    scope: 'zhiyu',
    taskType: 'chat',
    conversationId: 'chat_1',
    rules,
    budgetChars: 100
  });
  assert.ok(built.block.includes('【输出结构：组件头】'));
  assert.ok(!built.block.includes('【输出结构：组件尾】'));
  assert.ok(!built.block.includes('.leak'));
  assert.deepEqual(Array.from(built.stats.dedupedGroups), ['sb']);
  assert.ok(built.stats.conflicts.length >= 1);
  assert.equal(built.stats.overBudget, true);

  // 权限保护：userVisible=false 不可通过聊天控制修改
  const denied = ao.setSessionRuleOverride('zhiyu', 'chat_1', 'grp2', false, { rule: rules[1] });
  assert.equal(denied.ok, false);
  assert.equal(denied.reason, 'NOT_USER_VISIBLE');

  // 全局停用不可通过会话覆盖强制启用
  const deniedDisabled = ao.setSessionRuleOverride('zhiyu', 'chat_1', 'off1', true, { rule: { id: 'off1', enabled: false, userVisible: true } });
  assert.equal(deniedDisabled.ok, false);
  assert.equal(deniedDisabled.reason, 'GLOBALLY_DISABLED');

  // 允许用户临时关闭 grp1 -> 后续请求不再包含 grp1
  const okOff = ao.setSessionRuleOverride('zhiyu', 'chat_1', 'grp1', false, { rule: rules[0] });
  assert.equal(okOff.ok, true);
  const afterOff = ao.buildAIOutputPromptSection({
    scope: 'zhiyu',
    taskType: 'chat',
    conversationId: 'chat_1',
    rules
  });
  assert.ok(!afterOff.block.includes('【输出结构：组件头】'));
});

test('11.8 导入导出向后兼容：历史 v1 可导入，新版导入自动关闭 aiOutput 并清空 boundIds', () => {
  const env = loadPhase11Env();
  const transfer = env.AiWorkspaceRegexTransfer;

  const v1Payload = {
    format: 'ai-workspace-regex',
    schemaVersion: 1,
    scope: 'zhiyu',
    rules: [{
      name: '历史规则',
      pattern: 'hello',
      flags: 'g',
      replacement: 'world',
      enabled: true
    }]
  };
  const v1Check = transfer.validateRegexImportPayload(v1Payload);
  assert.equal(v1Check.schemaVersion, 1);

  const v2Payload = {
    format: 'ai-workspace-regex',
    schemaVersion: 2,
    scope: 'zhiyu',
    rules: [{
      name: '带AI输出的新规则',
      mode: 'general',
      pattern: '<StatusBar>',
      flags: 'g',
      replacement: '<div>ok</div>',
      enabled: true,
      binding: { usageScope: 'character', boundIds: ['foreign_char_id'] },
      aiOutput: { enabled: true, template: '<StatusBar></StatusBar>', timing: 'replyEnd' }
    }]
  };
  const v2Check = transfer.validateRegexImportPayload(v2Payload);
  assert.equal(v2Check.schemaVersion, 2);
  const norm = transfer.normalizeImportedRegexRule(v2Payload.rules[0], 0);
  assert.equal(norm.valid, true);
  assert.equal(norm.rule.aiOutput.enabled, false);
  assert.deepEqual(Array.from(norm.rule.binding.boundIds), []);
  assert.equal(norm.rule.binding.needsRebind, true);
});
