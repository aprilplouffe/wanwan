import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = process.cwd();

test('10.7: 替换模板 131072 vs 65536 兼容性审计已明确提示且未提高引擎上限', () => {
  const transferSrc = fs.readFileSync(path.join(ROOT, 'js/ai-workspace-regex-transfer.js'), 'utf8');
  const engineSrc = fs.readFileSync(path.join(ROOT, 'js/ai-workspace-regex-engine.js'), 'utf8');

  assert.ok(engineSrc.includes('maxReplacementLen: 65536'), '执行引擎安全上限必须保持 65536');
  assert.ok(transferSrc.includes('超过正式执行引擎上限 65536 字符'), '导入兼容校验需明确提示超过 65536');
});

test('10.7 / 正式接入: 正式聊天正则默认双开启 & 系统记忆档案独立开关默认双关闭', () => {
  const rendererSrc = fs.readFileSync(path.join(ROOT, 'js/ai-workspace-regex-renderer.js'), 'utf8');
  const archiveSrc = fs.readFileSync(path.join(ROOT, 'js/ai-workspace-memory-archive.js'), 'utf8');

  assert.ok(rendererSrc.includes('zhiyu: true') && rendererSrc.includes('dream: true'));
  assert.ok(archiveSrc.includes('var _archiveTestSwitches = {\n    zhiyu: false,\n    dream: false\n  };'));
});

test('10.7: index.html 正确按依赖顺序加载 10.6.3 - 10.6.7 新增模块', () => {
  const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  const iComp = html.indexOf('js/ai-workspace-regex-components.js');
  const iFloat = html.indexOf('js/ai-workspace-regex-floating.js');
  const iArch = html.indexOf('js/ai-workspace-memory-archive.js');
  assert.ok(iComp > 0 && iFloat > iComp && iArch > iFloat);
});

test('10.7: 悬浮组件保留 system_ 命名空间保护且不占用用户 4 入口配额', () => {
  const floatSrc = fs.readFileSync(path.join(ROOT, 'js/ai-workspace-regex-floating.js'), 'utf8');
  assert.ok(floatSrc.includes("system_ 为系统内置保留命名空间"));
  assert.ok(floatSrc.includes('MAX_ACTIVE_ENTRIES_PER_WORKSPACE: 4'));
  assert.ok(floatSrc.includes('MAX_OPEN_PANELS_PER_WORKSPACE: 1'));
});

test('10.7: 全局无 eval / new Function 等不安全执行', () => {
  for (const rel of [
    'js/ai-workspace-regex-floating.js',
    'js/ai-workspace-memory-archive.js'
  ]) {
    const src = fs.readFileSync(path.join(ROOT, rel), 'utf8');
    const codeOnly = src.replace(/\/\/.*$/gm, '');
    assert.equal(/\beval\s*\(/.test(codeOnly), false, `${rel} must not call eval`);
    assert.equal(/\bnew\s+Function\b/.test(codeOnly), false, `${rel} must not use new Function`);
  }
});
