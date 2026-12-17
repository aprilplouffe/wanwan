// ai-workspace-regex-tools.js — 知屿/织梦工具模式公共生成架构与辅助库
(function(global) {
  'use strict';

  var TOOL_CATEGORIES = ['component', 'symbol', 'textStyle', 'filter'];

  var toolGenerators = {
    component: null,
    symbol: null,
    textStyle: null,
    filter: null
  };

  function registerToolGenerator(category, generatorFn) {
    var cat = String(category || '').trim();
    if (TOOL_CATEGORIES.indexOf(cat) !== -1 && typeof generatorFn === 'function') {
      toolGenerators[cat] = generatorFn;
    }
  }

  function escapeRegexLiteral(text) {
    var str = String(text != null ? text : '');
    return str.replace(/[.*+?^${}()|[\]\/\\]/g, '\\$&');
  }

  function generateRegexFromTool(params) {
    var p = params && typeof params === 'object' ? params : {};
    var category = String(p.category || '').trim();

    if (TOOL_CATEGORIES.indexOf(category) === -1) {
      return {
        ok: false,
        category: category || 'unknown',
        error: {
          code: 'INVALID_CATEGORY',
          message: '非法的工具分类: ' + category
        },
        warnings: []
      };
    }

    var generator = toolGenerators[category];
    if (typeof generator !== 'function') {
      return {
        ok: false,
        category: category,
        error: {
          code: 'GENERATOR_NOT_IMPLEMENTED',
          message: '当前工具分类（' + category + '）的生成器尚未开放'
        },
        warnings: []
      };
    }

    try {
      var result = generator(p.target, p.options || {});
      if (!result || typeof result !== 'object') {
        return {
          ok: false,
          category: category,
          error: {
            code: 'INVALID_GENERATOR_OUTPUT',
            message: '生成器返回了无效的结构'
          },
          warnings: []
        };
      }
      return {
        ok: result.ok !== false,
        category: category,
        pattern: String(result.pattern || ''),
        flags: String(result.flags || 'g'),
        replacement: result.replacement !== undefined ? result.replacement : null,
        captures: Array.isArray(result.captures) ? result.captures : [],
        warnings: Array.isArray(result.warnings) ? result.warnings : [],
        error: result.error || null
      };
    } catch (err) {
      return {
        ok: false,
        category: category,
        error: {
          code: 'GENERATOR_EXCEPTION',
          message: String((err && err.message) || '生成过程中发生异常')
        },
        warnings: []
      };
    }
  }

  var regexToolsApi = {
    TOOL_CATEGORIES: TOOL_CATEGORIES,
    registerToolGenerator: registerToolGenerator,
    escapeRegexLiteral: escapeRegexLiteral,
    generateRegexFromTool: generateRegexFromTool,
    toolGenerators: toolGenerators
  };

  global.AiWorkspaceRegexTools = regexToolsApi;
})(typeof window !== 'undefined' ? window : globalThis);
