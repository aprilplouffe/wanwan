import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

function loadPreviewMod() {
  const ctx = {
    console,
    Date,
    Math,
    JSON,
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
  const code = fs.readFileSync(new URL('../js/ai-workspace-regex-preview.js', import.meta.url), 'utf8');
  vm.runInContext(code, ctx, { filename: 'ai-workspace-regex-preview.js' });
  return ctx.AiWorkspaceRegexPreview;
}

test('原生聊天排版：复现案例匹配 4 处且 srcdoc 保留原始换行与空行', () => {
  const preview = loadPreviewMod();
  const input = [
    '他伸手抱着你，轻轻哄着你',
    '“我很想你，小宝。”',
    '',
    '他伸手抱着你，轻轻哄着你：“我很想你，小宝。”',
    '',
    '“我很想你”，他伸手抱着你，轻轻哄着你，“小宝。”'
  ].join('\n');

  const re = new RegExp('“([^“”<>&\\r\\n]+)”', 'g');
  let count = 0;
  const replaced = input.replace(re, (_, inner) => {
    count += 1;
    return `<span class="misu-dialogue">“${inner}”</span>`;
  });

  assert.equal(count, 4);

  const globalCss = `.misu-dialogue {\n  color: #8b6fa8;\n  font-weight: 500;\n  line-height: inherit;\n  border-bottom: 1px dashed currentColor;\n}`;
  const srcdoc = preview.buildIsolatedPreviewSrcdoc({
    sanitizedBodyHtml: replaced,
    sanitizedGlobalCss: globalCss,
    sanitizedStyles: []
  }, { isDark: false });

  // 确认 body 使用 pre-wrap 保留原生换行与空行
  assert.ok(srcdoc.includes('body { padding: 12px 14px; white-space: pre-wrap; }'));
  // 确认无多余首尾换行包裹
  assert.ok(srcdoc.includes('<body>他伸手抱着你，轻轻哄着你\n<span class="misu-dialogue">“我很想你，小宝。”</span>\n\n他伸手抱着你'));
  assert.ok(srcdoc.includes('<span class="misu-dialogue">“小宝。”</span></body>'));
  // 确认未进行无差别 <br> 替换
  assert.ok(!srcdoc.includes('<br'));
  // 确认全局 CSS 正确注入
  assert.ok(srcdoc.includes('.misu-dialogue'));
});

test('独立块级组件排版保护、代码块保护与深浅色主题及 CSP 保持不变', () => {
  const preview = loadPreviewMod();
  const srcdocDark = preview.buildIsolatedPreviewSrcdoc({
    sanitizedBodyHtml: '第一段\n\n<div class="status-bar">状态栏</div>\n\n<pre><code>line1\n  line2</code></pre>',
    sanitizedGlobalCss: '',
    sanitizedStyles: []
  }, { isDark: true });

  assert.ok(srcdocDark.includes('data-preview-theme="dark"'));
  assert.ok(srcdocDark.includes('body > div, body > section, body > article, body > table, body > ul, body > ol, body > details, body > blockquote, body > form, body > nav, body > header, body > footer { white-space: normal; }'));
  assert.ok(srcdocDark.includes('pre, pre code { white-space: pre; }'));
  assert.ok(srcdocDark.includes("script-src 'none'"));
});
