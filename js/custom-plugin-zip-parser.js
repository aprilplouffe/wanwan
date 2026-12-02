// js/custom-plugin-zip-parser.js — 知屿自定义插件 ZIP 包安全解析、AI 工具声明验证与本地持久化安装模块
(function(global) {
  'use strict';

  var MAX_ZIP_SIZE = 15 * 1024 * 1024; // 15MB
  var MAX_UNCOMPRESSED_SIZE = 40 * 1024 * 1024; // 40MB
  var MAX_FILE_COUNT = 200;

  var SYSTEM_RESERVED_TOOL_NAMES = [
    'get_current_datetime',
    'roll_dice',
    'safe_calculator',
    'check_weather',
    'calculate',
    'get_current_time',
    'get_healing_quote',
    'roll_plot_dice',
    'trigger_random_event',
    'check_character_schedule',
    'random_pick',
    'current_time_query',
    'random_plot_event',
    'character_schedule',
    'random_choice_picker',
    'healing_quote'
  ];

  var FORBIDDEN_PERMISSIONS = [
    'api_key',
    'master_chat',
    'all_memories',
    'database_root',
    'system_admin',
    'bypass_auth'
  ];

  function sanitizeFilePath(rawPath) {
    var p = String(rawPath || '').trim().replace(/\\/g, '/');
    if (!p) return '';
    if (p.indexOf('..') !== -1 || p.indexOf('\0') !== -1 || /^[a-zA-Z]:/.test(p) || p.startsWith('/')) {
      throw new Error('检测到非法的危险文件路径（可能存在路径穿越风险）: ' + rawPath);
    }
    return p;
  }

  function validateToolDeclaration(toolDef, pluginId) {
    if (!toolDef || typeof toolDef !== 'object') {
      throw new Error('插件 tools 声明中存在无效的工具对象');
    }
    var name = String(toolDef.name || '').trim();
    if (!name || !/^[a-zA-Z_][a-zA-Z0-9_]*$/.test(name)) {
      throw new Error('工具声明名称无效: "' + name + '"（仅允许英文字母、数字和下划线，且以字母或下划线开头）');
    }

    if (SYSTEM_RESERVED_TOOL_NAMES.indexOf(name) !== -1) {
      throw new Error('工具名称 "' + name + '" 与知屿系统内置工具名称冲突，请更换');
    }

    var description = String(toolDef.description || '').trim();
    if (!description) {
      throw new Error('工具 "' + name + '" 缺少必要的 description 描述');
    }

    var parameters = toolDef.parameters && typeof toolDef.parameters === 'object'
      ? toolDef.parameters
      : { type: 'object', properties: {}, required: [] };

    if (parameters.type && parameters.type !== 'object') {
      throw new Error('工具 "' + name + '" 参数类型必须为 object');
    }

    var permissions = Array.isArray(toolDef.permissions)
      ? toolDef.permissions.map(function(p) { return String(p || '').trim(); }).filter(Boolean)
      : ['read_only'];

    for (var i = 0; i < permissions.length; i++) {
      var perm = permissions[i].toLowerCase();
      if (FORBIDDEN_PERMISSIONS.indexOf(perm) !== -1 || perm.includes('key') || perm.includes('admin') || perm.includes('database')) {
        throw new Error('工具 "' + name + '" 声明了非法的敏感系统权限 "' + permissions[i] + '"（插件无权访问 API Key 或系统核心数据）');
      }
    }

    return {
      pluginId: pluginId,
      name: name,
      fullName: pluginId + '.' + name,
      title: String(toolDef.title || name).trim(),
      description: description,
      parameters: {
        type: 'object',
        properties: parameters.properties && typeof parameters.properties === 'object' ? JSON.parse(JSON.stringify(parameters.properties)) : {},
        required: Array.isArray(parameters.required) ? parameters.required.map(String) : []
      },
      permissions: {
        readOnly: permissions.indexOf('read_only') !== -1 || permissions.length === 0,
        scopes: permissions,
        requiresConfirmation: true
      },
      executable: false
    };
  }

  function validateManifest(raw) {
    if (!raw || typeof raw !== 'object') {
      throw new Error('manifest.json 内容格式无效，必须为 JSON 对象');
    }
    var id = String(raw.id || '').trim();
    if (!id || !/^[a-zA-Z0-9_-]+$/.test(id)) {
      throw new Error('插件 manifest.json 缺少有效的 id 字段（仅允许英文, 数字, 下划线与中划线）');
    }
    var name = String(raw.name || '').trim();
    if (!name) {
      throw new Error('插件 manifest.json 缺少必填字段: name');
    }
    var version = String(raw.version || '1.0.0').trim();
    var main = String(raw.main || 'index.html').trim();
    if (!main || !/\.html$/i.test(main)) {
      throw new Error('插件 manifest.json 的 main 入口文件必须为 .html 后缀');
    }

    var rawTools = Array.isArray(raw.tools) ? raw.tools : [];
    var validatedTools = [];
    var seenToolNames = new Set();

    for (var i = 0; i < rawTools.length; i++) {
      var toolObj = validateToolDeclaration(rawTools[i], id);
      if (seenToolNames.has(toolObj.name)) {
        throw new Error('插件内部工具名称重复: ' + toolObj.name);
      }
      seenToolNames.add(toolObj.name);
      validatedTools.push(toolObj);
    }

    var permissions = Array.isArray(raw.permissions) ? raw.permissions.map(String) : [];
    for (var j = 0; j < permissions.length; j++) {
      var p = permissions[j].toLowerCase();
      if (FORBIDDEN_PERMISSIONS.indexOf(p) !== -1 || p.includes('key') || p.includes('admin')) {
        throw new Error('插件全局权限声明包含非法敏感项: ' + permissions[j]);
      }
    }

    return {
      id: id,
      name: name,
      version: version,
      description: String(raw.description || '').trim(),
      author: String(raw.author || '').trim(),
      main: main,
      permissions: permissions,
      tools: validatedTools
    };
  }

  async function parsePluginZip(zipFileOrBuffer) {
    if (!global.JSZip) {
      throw new Error('JSZip 库未加载，无法解析 ZIP 文件');
    }

    var arrayBuffer;
    if (zipFileOrBuffer instanceof File || zipFileOrBuffer instanceof Blob) {
      if (zipFileOrBuffer.size > MAX_ZIP_SIZE) {
        throw new Error('ZIP 文件体积超出限制（最大支持 15MB）');
      }
      arrayBuffer = await zipFileOrBuffer.arrayBuffer();
    } else if (zipFileOrBuffer instanceof ArrayBuffer) {
      if (zipFileOrBuffer.byteLength > MAX_ZIP_SIZE) {
        throw new Error('ZIP 文件体积超出限制（最大支持 15MB）');
      }
      arrayBuffer = zipFileOrBuffer;
    } else {
      throw new Error('无效的 ZIP 输入格式');
    }

    var zip;
    try {
      zip = await new global.JSZip().loadAsync(arrayBuffer);
    } catch (err) {
      throw new Error('ZIP 解压失败，文件可能已损坏或格式不正确: ' + (err.message || err));
    }

    var fileEntries = Object.keys(zip.files);
    if (fileEntries.length > MAX_FILE_COUNT) {
      throw new Error('ZIP 包内文件数量超出限制（最多允许 ' + MAX_FILE_COUNT + ' 个文件）');
    }

    var totalUncompressedBytes = 0;
    var fileMap = new Map();
    var manifestContent = null;
    var manifestPath = '';

    for (var i = 0; i < fileEntries.length; i++) {
      var relPath = fileEntries[i];
      var zipEntry = zip.files[relPath];
      if (zipEntry.dir) continue;

      var cleanPath = sanitizeFilePath(relPath);
      if (cleanPath.includes('__MACOSX/') || cleanPath.endsWith('.DS_Store')) {
        continue;
      }

      var contentBuffer = await zipEntry.async('arraybuffer');
      totalUncompressedBytes += contentBuffer.byteLength;
      if (totalUncompressedBytes > MAX_UNCOMPRESSED_SIZE) {
        throw new Error('ZIP 解压后总大小超出限制（最大允许 40MB）');
      }

      fileMap.set(cleanPath, contentBuffer);

      var lowerName = cleanPath.toLowerCase();
      if (lowerName === 'manifest.json' || lowerName.endsWith('/manifest.json')) {
        manifestPath = cleanPath;
        var textDecoder = new TextDecoder('utf-8');
        var jsonText = textDecoder.decode(contentBuffer);
        try {
          manifestContent = JSON.parse(jsonText);
        } catch (jsonErr) {
          throw new Error('manifest.json JSON 解析失败: ' + jsonErr.message);
        }
      }
    }

    if (!manifestContent) {
      throw new Error('ZIP 插件包中缺少必要的 manifest.json 配置文件');
    }

    var manifest = validateManifest(manifestContent);

    var entryFound = false;
    var actualEntryPath = '';
    var possiblePaths = [
      manifest.main,
      manifest.main.replace(/^\.\//, '')
    ];

    if (manifestPath.includes('/')) {
      var rootPrefix = manifestPath.slice(0, manifestPath.lastIndexOf('/') + 1);
      possiblePaths.push(rootPrefix + manifest.main);
    }

    for (var j = 0; j < possiblePaths.length; j++) {
      var p = possiblePaths[j];
      if (fileMap.has(p)) {
        entryFound = true;
        actualEntryPath = p;
        break;
      }
    }

    if (!entryFound) {
      var mainBase = manifest.main.split('/').pop();
      for (var [fPath] of fileMap.entries()) {
        if (fPath.endsWith('/' + mainBase) || fPath === mainBase) {
          entryFound = true;
          actualEntryPath = fPath;
          break;
        }
      }
    }

    if (!entryFound) {
      throw new Error('ZIP 插件包中未找到指定的入口 HTML 文件: ' + manifest.main);
    }

    var warnings = [];
    try {
      var entryBuffer = fileMap.get(actualEntryPath);
      if (entryBuffer) {
        var htmlText = new TextDecoder('utf-8').decode(entryBuffer);
        var srcRegex = /(?:src|href)=["']([^"'#:]+)["']/gi;
        var match;
        var basePath = actualEntryPath.includes('/') ? actualEntryPath.slice(0, actualEntryPath.lastIndexOf('/') + 1) : '';
        while ((match = srcRegex.exec(htmlText)) !== null) {
          var refPath = match[1].trim();
          if (!refPath || refPath.startsWith('http://') || refPath.startsWith('https://') || refPath.startsWith('data:')) {
            continue;
          }
          var resolvedRef = sanitizeFilePath(basePath + refPath);
          if (!fileMap.has(resolvedRef) && !fileMap.has(refPath)) {
            warnings.push('入口 HTML 引用的本地资源未在 ZIP 中找到: ' + refPath);
          }
        }
      }
    } catch (_) {}

    return {
      ok: true,
      manifest: manifest,
      manifestPath: manifestPath,
      entryPath: actualEntryPath,
      fileCount: fileMap.size,
      totalBytes: totalUncompressedBytes,
      files: fileMap,
      warnings: warnings
    };
  }

  async function installPluginZip(fileOrBuffer) {
    var parsed = await parsePluginZip(fileOrBuffer);
    if (!parsed || !parsed.ok) {
      throw new Error('ZIP 插件解析失败');
    }

    var manifest = parsed.manifest;
    var pluginId = manifest.id;

    var dbTable = null;
    if (window.db && window.db.customPlugins) {
      dbTable = window.db.customPlugins;
    }

    if (dbTable) {
      var existing = await dbTable.get(pluginId);
      if (existing) {
        throw new Error('插件安装冲突：已存在相同 ID（' + pluginId + '）的插件，无法重复安装或静默覆盖。');
      }
    }

    var filesObj = {};
    for (var [fPath, buf] of parsed.files.entries()) {
      filesObj[fPath] = buf;
    }

    var record = {
      id: pluginId,
      name: manifest.name,
      description: manifest.description,
      version: manifest.version,
      author: manifest.author,
      enabled: false,
      isZipPlugin: true,
      manifest: manifest,
      entryPath: parsed.entryPath,
      files: filesObj,
      tools: manifest.tools || [],
      updatedAt: Date.now()
    };

    try {
      if (dbTable) {
        await dbTable.put(record);
      } else {
        throw new Error('数据库 customPlugins 表不可用');
      }
    } catch (err) {
      if (dbTable) {
        try { await dbTable.delete(pluginId); } catch (_) {}
      }
      throw new Error('插件持久化保存失败: ' + (err.message || err));
    }

    return {
      ok: true,
      pluginId: pluginId,
      name: manifest.name,
      record: record
    };
  }

  async function getInstalledZipPlugins() {
    if (!window.db || !window.db.customPlugins) return [];
    try {
      var list = await window.db.customPlugins.toArray();
      return (list || []).filter(function(p) { return p && p.isZipPlugin; });
    } catch (_) {
      return [];
    }
  }

  global.CustomPluginZipParser = {
    parsePluginZip: parsePluginZip,
    validateManifest: validateManifest,
    validateToolDeclaration: validateToolDeclaration,
    installPluginZip: installPluginZip,
    getInstalledZipPlugins: getInstalledZipPlugins
  };

})(typeof window !== 'undefined' ? window : globalThis);
