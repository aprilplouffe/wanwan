import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';

const repoRoot = path.resolve(process.cwd());

function loadScript(relPath, sandbox) {
  const full = path.join(repoRoot, relPath);
  const code = fs.readFileSync(full, 'utf8');
  vm.runInContext(code, sandbox, { filename: relPath });
}

function makeBaseSandbox() {
  const sandbox = {
    console,
    setTimeout,
    clearTimeout,
    Date,
    Math,
    Object,
    Array,
    String,
    Number,
    Boolean,
    Promise,
    JSON,
    RegExp,
    Error,
    Map,
    Set,
    WeakMap,
    WeakSet
  };
  sandbox.window = sandbox;
  sandbox.globalThis = sandbox;
  vm.createContext(sandbox);
  return sandbox;
}

// 1. Test finalizeStreamingPresentation propagates render_rejected truthfully
{
  const sandbox = makeBaseSandbox();
  sandbox.AiWorkspaceRegexRenderer = {
    isScopeRenderEnabled: (scope) => scope === 'zhiyu' || scope === 'dream',
    getGlobalCssRevision: () => 1
  };
  sandbox.AiWorkspaceStorage = {
    getRegexRuleEpoch: () => 1,
    listRegexRules: () => Promise.resolve([]),
    onRegexRulesChanged: () => () => {},
    onRegexGlobalCssChanged: () => () => {}
  };
  sandbox.AiWorkspaceRegexEngine = {
    createRequestId: () => 'req_12f2',
    cancelRegexExecution: () => true,
    executeRegexPipeline: () => Promise.resolve({
      status: 'success',
      output: '<span class="misu-dialogue">“你好”</span>',
      summary: { matchedRules: 1, failedRules: 0, attemptedRules: 1, totalRules: 1, durationMs: 1 }
    })
  };

  loadScript('js/ai-workspace-regex-message-pipeline.js', sandbox);
  loadScript('js/ai-workspace-regex-stream.js', sandbox);

  const pipe = sandbox.AiWorkspaceRegexMessagePipeline;
  const stream = sandbox.AiWorkspaceRegexStream;

  const msg = { id: 'm_1', role: 'assistant', content: '“你好”', createdAt: 1700000000000 };
  const adaptedZ = pipe.adaptZhiyuMessage(msg, { conversationId: 'chat_1' });
  const adaptedD = pipe.adaptDreamMessage(msg, { conversationId: 'story_1' });
  assert.ok(adaptedZ.messageRevision.startsWith('rev_'), 'Zhiyu revision must use canonical rev_ format');
  assert.ok(adaptedD.messageRevision.startsWith('rev_'), 'Dream revision must use canonical rev_ format');
  assert.equal(adaptedZ.messageRevision, adaptedD.messageRevision, 'Same message snapshot produces deterministic revision');

  // Case A: renderController rejects render
  const rejectedCtrl = stream.createStreamingRegexController({
    scope: 'zhiyu',
    contextId: 'ctx_reject',
    conversationId: 'chat_1',
    messageId: 'm_1',
    messageRevision: adaptedZ.messageRevision,
    pipeline: pipe,
    renderController: {
      renderStreamingSnapshotView: () => ({ rendered: true }),
      renderMessagePresentation: () => ({ rendered: false, reason: 'CONTROLLER_DISPOSED' }),
      renderSafeFallback: () => ({ rendered: true })
    },
    isRenderEnabled: () => true
  });

  const rejRes = await stream.finalizeStreamingPresentation(rejectedCtrl, {
    finalRawContent: msg.content,
    messageRevision: adaptedZ.messageRevision
  });
  assert.equal(rejRes.ok, false, 'Rejected render must report ok: false');
  assert.equal(rejRes.status, 'render_rejected', 'Rejected render must report status: render_rejected');
  assert.equal(rejRes.reason, 'CONTROLLER_DISPOSED', 'Rejected render must preserve exact reason');
  stream.disposeStreamingController(rejectedCtrl, { disposeRenderer: false });

  // Case B: renderController accepts render
  let lastRendered = null;
  const okCtrl = stream.createStreamingRegexController({
    scope: 'dream',
    contextId: 'ctx_ok',
    conversationId: 'story_1',
    messageId: 'm_1',
    messageRevision: adaptedD.messageRevision,
    pipeline: pipe,
    renderController: {
      renderStreamingSnapshotView: () => ({ rendered: true }),
      renderMessagePresentation: (pres) => {
        lastRendered = pres;
        return { rendered: true, mode: 'mixed' };
      },
      renderSafeFallback: () => ({ rendered: true })
    },
    isRenderEnabled: () => true
  });

  const okRes = await stream.finalizeStreamingPresentation(okCtrl, {
    finalRawContent: msg.content,
    messageRevision: adaptedD.messageRevision
  });
  assert.equal(okRes.ok, true, 'Accepted render must report ok: true');
  assert.equal(okRes.status, 'completed', 'Accepted render must report status: completed');
  assert.equal(lastRendered.messageRevision, adaptedD.messageRevision);
  assert.equal(lastRendered.displayContent, '<span class="misu-dialogue">“你好”</span>');
  stream.disposeStreamingController(okCtrl, { disposeRenderer: false });

  // Case C: scope isolation preserved — zhiyu key cannot be read from dream slot
  assert.equal(pipe.getLatestPresentation({
    scope: 'zhiyu',
    contextId: 'ctx_ok',
    conversationId: 'story_1',
    messageId: 'm_1'
  }), null);
  assert.ok(pipe.getLatestPresentation({
    scope: 'dream',
    contextId: 'ctx_ok',
    conversationId: 'story_1',
    messageId: 'm_1'
  }) !== null);
}

// 2. Verify ai-workspace.js 12-F2 invariants
{
  const ws = fs.readFileSync(path.join(repoRoot, 'js/ai-workspace.js'), 'utf8');
  assert.ok(ws.includes('adaptedZhiyuFin && adaptedZhiyuFin.messageRevision'), 'Zhiyu finalize must reuse canonical adaptZhiyuMessage revision');
  assert.ok(ws.includes('adaptedDreamFin && adaptedDreamFin.messageRevision'), 'Dream finalize must reuse canonical adaptDreamMessage revision');
  assert.ok(ws.includes('rec.finalizing && rec.revision === adapted.messageRevision'), 'Regex pass must not dispose in-flight finalizing controller');
  assert.ok(ws.includes('var syncResZ = rec.controller.renderMessagePresentation(cachedPresZ);'), 'Zhiyu pass must synchronously restore valid cached presentation');
  assert.ok(ws.includes('var syncResD = rec.controller.renderMessagePresentation(cachedPresD);'), 'Dream pass must synchronously restore valid cached presentation');
  assert.ok(ws.includes("else if (!msg.streaming && isChatRegexEnabled('zhiyu') && msg.content)"), 'updateStreamingBubbleDom must not overwrite finalized bubble with raw markdown');
  assert.ok(!ws.includes('MutationObserver'), 'Must not introduce MutationObserver workaround');
}

// 3. Verify index.html cache-busting versions
{
  const html = fs.readFileSync(path.join(repoRoot, 'index.html'), 'utf8');
  assert.ok(html.includes('js/ai-workspace-regex-stream.js?v=1.0.1'), 'stream script version bumped');
  assert.ok(html.includes('js/ai-workspace.js?v=2.0.34'), 'ai-workspace script version bumped');
}

console.log('ALL 12-F2 PERSISTENCE TESTS PASSED');
