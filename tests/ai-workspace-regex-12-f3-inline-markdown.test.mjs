import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';

const repoRoot = path.resolve(process.cwd());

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

function loadScript(relPath, sandbox) {
  const code = fs.readFileSync(path.join(repoRoot, relPath), 'utf8');
  vm.runInContext(code, sandbox, { filename: relPath });
}

const sandbox = makeBaseSandbox();
loadScript('js/ai-workspace-regex-tools.js', sandbox);
loadScript('js/ai-workspace-regex-renderer.js', sandbox);

const tools = sandbox.AiWorkspaceRegexTools;
const rnd = sandbox.AiWorkspaceRegexRenderer;

// Case A: 中文对白（安全行内 style）不进入 iframe，不生成边框容器
{
  const segs = rnd.parseMixedContentSegments('<span style="color:#8b6fa8;background-color:#f3e8ff;border-radius:4px;padding:1px 4px">“你好呀。”</span>');
  assert.equal(segs.length, 1);
  assert.equal(segs[0].type, 'markdown');
  assert.equal(segs[0].hasSafeInline, true);

  const tok = rnd.tokenizeHostSafeInlineHtml('<span style="color:#8b6fa8;background-color:#f3e8ff">“你好呀。”</span>');
  assert.equal(tok.ok, true);
  assert.equal(tok.hasTokens, true);
  assert.equal(tok.tokens.length, 1);
  assert.equal(tok.tokens[0].tagName, 'span');
  assert.equal(tok.tokens[0].textContent, '“你好呀。”');
  assert.equal(tok.tokens[0].styles.color, '#8b6fa8');
  assert.equal(tok.tokens[0].styles['background-color'], '#f3e8ff');
}

// Case B: Markdown 加粗与行内美化混排（不产生 iframe，占位符不破坏 **bold**）
{
  const input = '没问题，**暗号**<span style="background-color:#fde68a">“兔子”</span>，我记下了！';
  const segs = rnd.parseMixedContentSegments(input);
  assert.equal(segs.length, 1);
  assert.equal(segs[0].type, 'markdown');

  const tok = rnd.tokenizeHostSafeInlineHtml(input);
  assert.equal(tok.ok, true);
  assert.ok(tok.tokenizedText.includes('**暗号**'), 'Markdown bold syntax preserved outside placeholder');
  assert.ok(!tok.tokenizedText.includes('<span'), 'Raw span replaced by trusted nonce token');
  assert.equal(tok.tokens[0].textContent, '“兔子”');
}

// Case C: Markdown 列表与行内美化混排
{
  const input = '- 在当前对话中：**暗号**是<span style="background-color:#fde68a">“兔子”</span>。\n- 在新窗口中：根据实际记忆机制处理。';
  const segs = rnd.parseMixedContentSegments(input);
  assert.equal(segs.length, 1);
  assert.equal(segs[0].type, 'markdown');

  const tok = rnd.tokenizeHostSafeInlineHtml(input);
  assert.equal(tok.ok, true);
  assert.ok(tok.tokenizedText.startsWith('- 在当前对话中：**暗号**是'));
  assert.equal(tok.tokens.length, 1);
}

// Case D: 正文/行内美化 与 复杂块级 HTML 组件混排
{
  const input = '前置说明<span style="color:#ec4899">“对白”</span>\n\n<div class="status-card"><p>角色状态</p></div>\n\n后续正文。';
  const segs = rnd.parseMixedContentSegments(input);
  assert.equal(segs.length, 3);
  assert.equal(segs[0].type, 'markdown');
  assert.equal(segs[1].type, 'component');
  assert.equal(segs[1].inlineCompact, false);
  assert.equal(segs[2].type, 'markdown');
}

// Case G-CSS: 简单全局 CSS 类名映射（不注入宿主 CSS / 类名）；复杂规则安全退回 iframe
{
  const simpleGlobal = {
    enabled: true,
    sanitizedCss: '.misu-dialogue { color: #8b6fa8; font-weight: 500; line-height: inherit; border-bottom: 1px dashed currentColor; }'
  };
  const segsOk = rnd.parseMixedContentSegments('他说：<span class="misu-dialogue">“晚安。”</span>', simpleGlobal);
  assert.equal(segsOk.length, 1);
  assert.equal(segsOk[0].type, 'markdown');

  const tokOk = rnd.tokenizeHostSafeInlineHtml('他说：<span class="misu-dialogue">“晚安。”</span>', simpleGlobal);
  assert.equal(tokOk.ok, true);
  assert.equal(tokOk.tokens[0].styles.color, '#8b6fa8');
  assert.equal(tokOk.tokens[0].styles['font-weight'], '500');
  assert.equal(tokOk.tokens[0].styles['border-bottom'], '1px dashed currentColor');

  // 复杂伪元素 / 定位属性 / 无匹配类名 -> 退回隔离 iframe，不静默丢弃样式
  const complexGlobal = {
    enabled: true,
    sanitizedCss: '.badge-glow { color: #fff; background: linear-gradient(90deg,#f00,#00f); }\n.badge-pseudo::before { content: "x"; }'
  };
  const segsComplex1 = rnd.parseMixedContentSegments('<span class="badge-glow">hi</span>', complexGlobal);
  assert.equal(segsComplex1[0].type, 'component');
  const segsComplex2 = rnd.parseMixedContentSegments('<span class="badge-pseudo">hi</span>', complexGlobal);
  assert.equal(segsComplex2[0].type, 'component');
  const segsUnresolved = rnd.parseMixedContentSegments('<span class="unknown-cls">hi</span>', simpleGlobal);
  assert.equal(segsUnresolved[0].type, 'component');
}

// 安全边界：禁止危险属性/CSS/标签/未闭合标签进入宿主 DOM
{
  const badInputs = [
    '<span onclick="alert(1)" style="color:red">hi</span>',
    '<span id="x" style="color:red">hi</span>',
    '<span data-x="1" style="color:red">hi</span>',
    '<span style="position:fixed;top:0;color:red">hi</span>',
    '<span style="color:red !important">hi</span>',
    '<span style="background:url(https://evil.test/x.png)">hi</span>',
    '<span style="color:var(--x)">hi</span>',
    '<span style="color:red">unclosed',
    '<span style="color:red"><b>nested</b></span>',
    '<img src="https://example.com/a.png" alt="a">'
  ];
  for (const raw of badInputs) {
    const res = rnd.tokenizeHostSafeInlineHtml(raw);
    assert.equal(res.ok, false, `Should reject unsafe inline HTML for host path: ${raw}`);
  }
}

// 代码块与行内代码保护：代码内的 span 绝不转义/替换
{
  const inlineCode = '示例：`<span style="color:red">代码</span>` 和正文<span style="color:#ec4899">“真对白”</span>';
  const tok = rnd.tokenizeHostSafeInlineHtml(inlineCode);
  assert.equal(tok.ok, true);
  assert.equal(tok.tokens.length, 1);
  assert.equal(tok.tokens[0].textContent, '“真对白”');
  assert.ok(tok.tokenizedText.includes('`<span style="color:red">代码</span>`'));
}

// Case F: 50 条含安全行内美化的历史消息均走 markdown 路径，零 iframe 配额占用
{
  let componentCount = 0;
  for (let i = 0; i < 50; i++) {
    const segs = rnd.parseMixedContentSegments(`第${i}条：<span style="color:#8b6fa8;background-color:#f3e8ff">“你好 ${i}”</span>`);
    for (const s of segs) {
      if (s.type === 'component') componentCount += 1;
    }
  }
  assert.equal(componentCount, 0, '50 safe inline messages must consume 0 iframe slots');
}

// 中文及各类符号匹配生成器核查
{
  const pairs = [
    ['“', '”', '他说“第一句”又说“第二句”。', ['“第一句”', '“第二句”']],
    ['"', '"', 'He said "a" and "b".', ['"a"', '"b"']],
    ['‘', '’', '心里想‘甲’还有‘乙’。', ['‘甲’', '‘乙’']],
    ["'", "'", "word 'a' and 'b'", ["'a'", "'b'"]],
    ['（', '）', '动作（笑）然后（点头）', ['（笑）', '（点头）']],
    ['(', ')', 'note (1) and (2)', ['(1)', '(2)']],
    ['《', '》', '读了《红楼梦》和《西游记》', ['《红楼梦》', '《西游记》']],
    ['……', '……', '停顿……沉默……继续', ['……沉默……']]
  ];
  for (const [s, e, text, expected] of pairs) {
    const gen = tools.generateRegexFromTool({ category: 'symbol', target: '', options: { startSymbol: s, endSymbol: e, allowMultiline: false } });
    assert.equal(gen.ok, true);
    const re = new RegExp(gen.pattern, gen.flags);
    assert.deepEqual(text.match(re), expected, `Symbol match failed for ${s}...${e}`);
  }
  // 跨段落匹配仅在 allowMultiline: true 时命中
  const singleLine = tools.generateRegexFromTool({ category: 'symbol', target: '', options: { startSymbol: '“', endSymbol: '”', allowMultiline: false } });
  const multiLine = tools.generateRegexFromTool({ category: 'symbol', target: '', options: { startSymbol: '“', endSymbol: '”', allowMultiline: true } });
  const crossPara = '“第一段\n\n第二段”';
  assert.equal(crossPara.match(new RegExp(singleLine.pattern, singleLine.flags)), null);
  assert.deepEqual(crossPara.match(new RegExp(multiLine.pattern, multiLine.flags)), ['“第一段\n\n第二段”']);
}

// 流式与最终使用同一安全路径验证
{
  const globalCss = {
    enabled: true,
    sanitizedCss: '.misu-dialogue { color: #8b6fa8; }'
  };
  const streamRes = rnd.analyzeStreamingContent('他说：<span class="misu-dialogue">“你好。”</span>', [], globalCss);
  assert.equal(streamRes.status, 'complete');
  assert.equal(streamRes.completedSegments.length, 1);
  assert.equal(streamRes.completedSegments[0].type, 'markdown');
}

// index.html 版本号更新核查
{
  const html = fs.readFileSync(path.join(repoRoot, 'index.html'), 'utf8');
  assert.ok(html.includes('js/ai-workspace-regex-renderer.js?v=1.0.2'));
}

console.log('ALL 12-F3 INLINE MARKDOWN TESTS PASSED');
