import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import path from 'node:path';

const ROOT = process.cwd();

function loadInteraction() {
  const sandbox = { console, Math, Object, Array, Number, String, Boolean, RegExp, Date, Map, Set };
  sandbox.window = sandbox;
  sandbox.globalThis = sandbox;
  vm.createContext(sandbox);
  const code = fs.readFileSync(path.join(ROOT, 'js/ai-workspace-regex-interaction.js'), 'utf8');
  vm.runInContext(code, sandbox, { filename: 'js/ai-workspace-regex-interaction.js' });
  return sandbox.AiWorkspaceRegexInteraction;
}

test('10.6.4: 动作白名单包含 toggle/open/close/select-tab/reset/minimize/restore/expand-all/collapse-all/set-visible', () => {
  const iMod = loadInteraction();
  const snap = iMod.getActionRegistrySnapshot();
  for (const act of ['toggle', 'open', 'close', 'select-tab', 'reset', 'minimize', 'restore', 'expand-all', 'collapse-all', 'set-visible']) {
    assert.ok(snap.supportedActions.includes(act), `missing action: ${act}`);
  }
  assert.equal(snap.reservedActions.length, 0);
});

test('10.6.4: expand-all / collapse-all / set-visible / minimize / restore 严格限定于当前实例', () => {
  const iMod = loadInteraction();
  const ctx = {
    scope: 'zhiyu',
    contextId: 'ctx_1',
    contextToken: 'tok_1',
    conversationId: 'conv_1',
    messageId: 'msg_1',
    messageRevision: 1,
    ruleEpoch: 1,
    styleRevision: 1
  };
  const reg = iMod.registerComponentInstance({
    ...ctx,
    targets: ['p1', 'p2']
  });
  assert.equal(reg.ok, true);
  const instId = reg.instanceId;
  const trustedCtx = { ...ctx, contextToken: reg.identity.contextToken };

  const send = (id, action, payload) => iMod.dispatchComponentAction({
    protocolVersion: 1,
    eventId: id,
    componentInstanceId: instId,
    componentGeneration: reg.identity.componentGeneration,
    action,
    payload
  }, trustedCtx);

  assert.equal(send('e1', 'expand-all').ok, true);
  assert.equal(iMod.getComponentInteractionState(instId).expandedTargets.length, 2);

  assert.equal(send('e2', 'collapse-all').ok, true);
  assert.equal(iMod.getComponentInteractionState(instId).expandedTargets.length, 0);

  assert.equal(send('e3', 'set-visible', { visible: false }).ok, true);
  assert.equal(iMod.getComponentInteractionState(instId).visible, false);

  assert.equal(send('e4', 'minimize').ok, true);
  assert.equal(iMod.getComponentInteractionState(instId).minimized, true);

  assert.equal(send('e5', 'restore').ok, true);
  assert.equal(iMod.getComponentInteractionState(instId).minimized, false);

  // 跨业务伪造拒绝
  const cross = iMod.dispatchComponentAction({
    protocolVersion: 1,
    eventId: 'e_cross',
    componentInstanceId: instId,
    componentGeneration: reg.identity.componentGeneration,
    action: 'collapse-all'
  }, { ...trustedCtx, scope: 'dream' });
  assert.equal(cross.ok, false);
});

test('10.6.4: 不支持脚本检测与声明式迁移提示（不修改原文、不执行脚本）', () => {
  const iMod = loadInteraction();
  const clean = iMod.detectUnsupportedScriptNotice('<button data-aiw-action="toggle" data-aiw-target="a">点我</button>');
  assert.equal(clean.hasUnsupportedScript, false);

  const bad = iMod.detectUnsupportedScriptNotice('<script>alert(1)</script><button onclick="eval(x)">x</button>');
  assert.equal(bad.hasUnsupportedScript, true);
  assert.ok(bad.findings.includes('script_tag'));
  assert.ok(bad.findings.includes('inline_event_handler'));
  assert.ok(bad.findings.includes('eval_call'));
  assert.ok(bad.message.includes('声明式交互属性'));
  assert.ok(bad.migrationExamples.length >= 2);
});
