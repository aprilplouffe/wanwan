// ai-workspace-storage.js — 知屿（AI 工作空间）持久化存储层（配置、预设、专属 API 与独立聊天记录）
// 严格复用现有 WanWanDB 的 db.config 键值表（不修改 db.js 数据库版本，不混入微信 db.chats/db.messages），并辅以 localStorage 兜底镜像。
(function(global) {
  'use strict';

  var CACHE_STORAGE_KEY = 'wanwan_aiw_storage_cache_v1';

  var KEYS = {
    PROFILE: 'aiw_profile',
    PERSONALIZATION: 'aiw_personalization',
    APPEARANCE: 'aiw_appearance',
    GENERAL: 'aiw_general',
    PRESET_IDS: 'aiw_preset_ids',
    PRESET_PREFIX: 'aiw_preset:',
    PRESETS_INIT: 'aiw_presets_initialized',
    DEFAULT_PRESET_ID: 'aiw_default_preset_id',
    API_CONFIG: 'aiw_api_config',
    SUMMARY_API_CONFIG: 'aiw_summary_api_config',
    AUX_API_CONFIG: 'aiw_aux_api_config',
    API_PRESETS: 'aiw_api_presets',
    SELECTED_MODEL: 'aiw_selected_model',
    CHAT_IDS: 'aiw_chat_ids',
    CHAT_PREFIX: 'aiw_chat:',
    MEMORY_SETTINGS: 'aiw_memory_settings',
    MEMORY_IDS: 'aiw_memory_ids',
    MEMORY_PREFIX: 'aiw_memory:',
    MEMORY_TASKS: 'aiw_memory_tasks',
    DELETED_MEMORY_SIGS: 'aiw_deleted_memory_sigs',
    WORLDBOOK_IDS: 'aiw_worldbook_ids',
    WORLDBOOK_PREFIX: 'aiw_worldbook:',
    FAVORITES: 'aiw_favorites',
    PLUGIN_SETTINGS: 'aiw_plugin_settings',
    PROJECT_IDS: 'aiw_project_ids',
    PROJECT_PREFIX: 'aiw_project:',
    PROJECT_MEMORY_SETTINGS_PREFIX: 'aiw_proj_mem_settings:',
    PROJECT_DOC_IDS_PREFIX: 'aiw_proj_doc_ids:',
    PROJECT_DOC_PREFIX: 'aiw_proj_doc:',
    GLOBAL_DOC_IDS: 'aiw_global_doc_ids',
    GLOBAL_DOC_PREFIX: 'aiw_global_doc:',
    GLOBAL_TAG_LIST: 'aiw_global_tag_list_v1',
    FILE_ASSET_PREFIX: 'aiw_file_asset:',
    FILE_ASSET_HASH_INDEX: 'aiw_file_asset_hash_index',
    DREAM_STORY_IDS: 'aiw_dream_story_ids',
    DREAM_STORY_PREFIX: 'aiw_dream_story:',
    DREAM_STORY_COUNTER: 'aiw_dream_story_counter_v1',
    DREAM_FONT_ASSET_PREFIX: 'aiw_dream_font_asset:',
    DREAM_FONT_INDEX: 'aiw_dream_font_index_v1',
    DREAM_AVATAR_ASSET_PREFIX: 'aiw_dream_avatar_asset:',
    DREAM_AVATAR_INDEX: 'aiw_dream_avatar_index_v1',
    DREAM_BUBBLE_ASSET_PREFIX: 'aiw_dream_bubble_asset:',
    DREAM_BUBBLE_INDEX: 'aiw_dream_bubble_index_v1',
    DREAM_BUBBLE_PRESET_IDS: 'aiw_dream_bubble_preset_ids_v1',
    DREAM_BUBBLE_PRESET_PREFIX: 'aiw_dream_bubble_preset:',
    DREAM_FONT_PRESET_IDS: 'aiw_dream_font_preset_ids_v1',
    DREAM_FONT_PRESET_PREFIX: 'aiw_dream_font_preset:',
    DREAM_BG_ASSET_PREFIX: 'aiw_dream_bg_asset:',
    DREAM_BG_INDEX: 'aiw_dream_bg_index_v1',
    DREAM_BG_PRESET_IDS: 'aiw_dream_bg_preset_ids_v1',
    DREAM_BG_PRESET_PREFIX: 'aiw_dream_bg_preset:',
    DREAM_AVATAR_PRESET_IDS: 'aiw_dream_avatar_preset_ids_v1',
    DREAM_AVATAR_PRESET_PREFIX: 'aiw_dream_avatar_preset:',
    DREAM_NINESLICE_PRESET_IDS: 'aiw_dream_nineslice_preset_ids_v1',
    DREAM_NINESLICE_PRESET_PREFIX: 'aiw_dream_nineslice_preset:',
    DREAM_CSS_PRESET_IDS: 'aiw_dream_css_preset_ids_v1',
    DREAM_CSS_PRESET_PREFIX: 'aiw_dream_css_preset:',
    DREAM_THEME_PRESET_IDS: 'aiw_dream_theme_preset_ids_v1',
    DREAM_THEME_PRESET_PREFIX: 'aiw_dream_theme_preset:',
    DREAM_NARRATIVE_PRESET_IDS_PREFIX: 'aiw_dream_narrative_preset_ids_v1:',
    DREAM_NARRATIVE_PRESET_PREFIX: 'aiw_dream_narrative_preset:',
    DREAM_BUILTIN_PRESET_OVERRIDE_PREFIX: 'aiw_dream_builtin_preset_override_v1:',
    DREAM_WRITING_STYLES_PREFIX: 'aiw_dream_writing_styles_v1:',
    DREAM_WRITING_STYLES_INIT_PREFIX: 'aiw_dream_writing_styles_init_v1:',
    ZHIYU_PROMPT_PRESET_IDS_PREFIX: 'aiw_zhiyu_prompt_preset_ids_v1:',
    ZHIYU_PROMPT_PRESET_PREFIX: 'aiw_zhiyu_prompt_preset:',
    ZHIYU_ACTIVE_PROMPT_PRESET_ID: 'aiw_zhiyu_active_prompt_preset_id_v1'
  };

  var DEFAULT_LOCAL_USER_ID = 'local_user';
  var BUILTIN_DREAM_NARRATIVE_PRESET_ID = 'builtin_default_dream_preset';
  var DREAM_NARRATIVE_PRESET_NAME_MAX = 30;
  var DREAM_NARRATIVE_PRESET_DESC_MAX = 200;
  var DREAM_NARRATIVE_PRESET_PROMPT_MAX = 20000;
  var DEFAULT_BUILTIN_DREAM_PRESET_PROMPT =
    '1. 保持自然、沉浸的剧情叙事方式，严禁使用普通 AI 助手的简短问答、总结陈词或客服式回复。\n' +
    '2. 严格贴合角色设定的性格、身份、语气与人物背景，结合当前故事设定与历史记忆自然展开互动，避免人物行为突兀转变或违背既定事实。\n' +
    '3. 结合上下文与角色自身动机自然推进剧情，既可回应用户的行动，也可在合适时机推动新事件或场景变化；保持人物边界，不无故替用户做重大决定或抢夺用户台词。\n' +
    '4. 注重场景环境、人物动作、神态微表情、心理变化与人物对话的协调呈现，避免机械表达、空洞套话与重复描写。';
  var DREAM_WRITING_STYLE_NAME_MAX = 40;
  var DREAM_WRITING_STYLE_DESC_MAX = 200;
  var DREAM_WRITING_STYLE_PROMPT_MAX = 6000;
  var DREAM_WRITING_STYLE_INTENSITIES = ['light', 'medium', 'strong'];
  var DEFAULT_DREAM_WRITING_STYLE_INTENSITY = 'medium';
  var DEFAULT_DREAM_WRITING_STYLE_STARTERS = [
    {
      id: 'dream_style_delicate_emotion',
      name: '细腻情感',
      description: '注重微表情、细小动作与心理递进，含蓄自然地展现人物情绪与关系张力。',
      prompt: '注重人物微表情、细小动作、心理变化与情绪递进。通过自然的细节表现人物关系，避免直接解释所有情绪。'
    },
    {
      id: 'dream_style_cinematic_narrative',
      name: '电影感叙事',
      description: '以光影、空间声响与镜头调度构建画面感，让场景切换与节奏富有张力。',
      prompt: '通过光影、空间、环境声音、人物动作与镜头感构建场景，使剧情具有画面感和自然的节奏变化。'
    },
    {
      id: 'dream_style_natural_dialogue',
      name: '生活化对话',
      description: '对话贴近真实口语与当下心境，符合人物性格身份，避免刻意书面化。',
      prompt: '人物对话自然、真实，符合人物身份、性格和当下情绪，避免过度书面化和刻意华丽的表达。'
    }
  ];
  var DREAM_NARRATIVE_STYLE_VALUES = ['delicate', 'cinematic', 'daily', 'dramatic'];
  var DEFAULT_DREAM_NARRATIVE_STYLE = 'delicate';
  var DREAM_STORY_PACING_VALUES = ['slow', 'balanced', 'fast'];
  var DEFAULT_DREAM_STORY_PACING = 'balanced';
  var DREAM_DETAIL_LEVEL_MIN = 0;
  var DREAM_DETAIL_LEVEL_MAX = 100;
  var DREAM_DETAIL_LEVEL_STEP = 5;
  var DEFAULT_DREAM_DETAIL_LEVEL = 60;
  var DREAM_INTERACTION_STYLE_VALUES = ['gentle', 'natural', 'proactive', 'tension'];
  var DEFAULT_DREAM_INTERACTION_STYLE = 'natural';
  var DREAM_PROMPT_MODULE_NAME_MAX = 30;
  var DREAM_PROMPT_MODULE_DESC_MAX = 150;
  var DREAM_PROMPT_MODULE_CONTENT_MAX = 10000;
  var DREAM_PROMPT_ENTRY_TITLE_MAX = 50;
  var DREAM_PROMPT_ENTRY_CONTENT_MAX = 10000;
  var DREAM_PROMPT_LEGACY_ENTRY_TITLE = '原有提示词';
  var DREAM_PROMPT_MODULE_INJECTION_POSITIONS = ['preset', 'after_story', 'after_recent'];
  var DEFAULT_DREAM_PROMPT_MODULE_INJECTION_POSITION = 'preset';
  var DREAM_PROMPT_MODULE_PRIORITIES = ['normal', 'high', 'critical'];
  var DEFAULT_DREAM_PROMPT_MODULE_PRIORITY = 'normal';
  var INITIAL_DREAM_PROMPT_MODULE_TEMPLATES = [
    {
      templateKey: 'core_narrative',
      name: '核心叙事规则',
      description: '控制故事的基本叙事原则。',
      enabled: true
    },
    {
      templateKey: 'character_constraints',
      name: '角色行为约束',
      description: '保持角色性格、行为与人物关系的一致性。',
      enabled: true
    },
    {
      templateKey: 'style_expression',
      name: '文风与语言表达',
      description: '控制故事的文字风格与描写方式。',
      enabled: true
    },
    {
      templateKey: 'plot_progression',
      name: '剧情推进规则',
      description: '控制剧情节奏、事件发展和情感递进。',
      enabled: true
    },
    {
      templateKey: 'reply_format',
      name: '回复格式',
      description: '控制回复结构、段落和表达格式。',
      enabled: false
    }
  ];

  // ===== 知屿主体独立预设存储常量（与织梦预设、角色预设、世界书完全隔离） =====
  var BUILTIN_ZHIYU_PROMPT_PRESET_ID = 'builtin_default_zhiyu_preset';
  var ZHIYU_PROMPT_PRESET_NAME_MAX = 30;
  var ZHIYU_PROMPT_PRESET_DESC_MAX = 200;
  var ZHIYU_PROMPT_MODULE_NAME_MAX = 30;
  var ZHIYU_PROMPT_MODULE_DESC_MAX = 150;
  var ZHIYU_PROMPT_MODULE_CONTENT_MAX = DREAM_PROMPT_MODULE_CONTENT_MAX;
  var ZHIYU_PROMPT_ENTRY_TITLE_MAX = 50;
  var ZHIYU_PROMPT_ENTRY_CONTENT_MAX = 10000;
  var ZHIYU_PROMPT_DEFAULT_ENTRY_TITLE = '未命名提示词';
  var ZHIYU_NARRATIVE_STYLE_VALUES = DREAM_NARRATIVE_STYLE_VALUES;
  var DEFAULT_ZHIYU_NARRATIVE_STYLE = DEFAULT_DREAM_NARRATIVE_STYLE;
  var ZHIYU_STORY_PACING_VALUES = DREAM_STORY_PACING_VALUES;
  var DEFAULT_ZHIYU_STORY_PACING = DEFAULT_DREAM_STORY_PACING;
  var ZHIYU_PROMPT_DETAIL_LEVEL_MIN = 0;
  var ZHIYU_PROMPT_DETAIL_LEVEL_MAX = 100;
  var ZHIYU_PROMPT_DETAIL_LEVEL_STEP = DREAM_DETAIL_LEVEL_STEP;
  var DEFAULT_ZHIYU_DETAIL_LEVEL = DEFAULT_DREAM_DETAIL_LEVEL;
  var ZHIYU_INTERACTION_STYLE_VALUES = DREAM_INTERACTION_STYLE_VALUES;
  var DEFAULT_ZHIYU_INTERACTION_STYLE = DEFAULT_DREAM_INTERACTION_STYLE;
  var ZHIYU_PROMPT_INJECTION_POSITIONS = ['preset', 'after_story', 'after_recent'];
  var DEFAULT_ZHIYU_PROMPT_INJECTION_POSITION = 'preset';
  var ZHIYU_PROMPT_PRIORITIES = ['normal', 'high', 'critical'];
  var DEFAULT_ZHIYU_PROMPT_PRIORITY = 'normal';

  var MEMORY_STRATEGY_PRESETS = {
    natural: {
      id: 'natural',
      label: '自然 · 推荐',
      summary: '兼顾上下文连贯与开销控制，适合日常绝大多数对话',
      summaryTriggerChars: 3200,
      recentRawMessagesLimit: 20,
      maxMemoryRecallCount: 5,
      maxSingleMemoryLength: 260
    },
    token_saver: {
      id: 'token_saver',
      label: '省 Token',
      summary: '更早触发阶段摘要并精简近期原文与记忆召回条数，减少上下文占用',
      summaryTriggerChars: 1400,
      recentRawMessagesLimit: 8,
      maxMemoryRecallCount: 2,
      maxSingleMemoryLength: 140
    },
    recall_more: {
      id: 'recall_more',
      label: '记得更多',
      summary: '保留更多近期原始消息与历史记忆召回条数，适合复杂长程协作',
      summaryTriggerChars: 5600,
      recentRawMessagesLimit: 32,
      maxMemoryRecallCount: 8,
      maxSingleMemoryLength: 380
    }
  };

  var MEMORY_SETTING_BOUNDS = {
    summaryTriggerChars: { min: 400, max: 12000, def: 3200 },
    recentRawMessagesLimit: { min: 2, max: 60, def: 20 },
    summaryIntervalMessages: { min: 4, max: 100, def: 20 },
    summaryMergeThreshold: { min: 2, max: 30, def: 10 },
    maxMemoryRecallCount: { min: 1, max: 12, def: 5 },
    maxSingleMemoryLength: { min: 60, max: 500, def: 260 }
  };

  var MAX_CUSTOM_SUMMARY_PROMPT_LENGTH = 1000;

  var DEFAULT_MEMORY_SETTINGS = {
    shortTermContext: true,
    autoSummary: true,
    summaryModelMode: 'follow_chat',
    customSummaryPrompt: '',
    summaryReadWorldBook: false,
    crossChatMemory: true,
    useMemory: true,
    autoMemory: true,
    referenceHistoryChats: true,
    strategy: 'natural',
    summaryTriggerChars: 3200,
    recentRawMessagesLimit: 20,
    summaryIntervalMessages: 20,
    summaryMergeThreshold: 10,
    maxMemoryRecallCount: 5,
    maxSingleMemoryLength: 260,
    updatedAt: 0
  };

  var MEMORY_CATEGORIES = ['偏好', '习惯', '长期计划', '项目', '决定', '备忘', '身份信息'];
  var MEMORY_SCOPES = ['user', 'chat', 'project'];

  var ACCENT_PRESETS = [
    { id: 'pink', label: '粉色', color: '#ec4899' },
    { id: 'coral', label: '珊瑚红', color: '#e11d48' },
    { id: 'blue', label: '晴空蓝', color: '#2563eb' },
    { id: 'green', label: '鼠尾草', color: '#059669' },
    { id: 'amber', label: '琥珀金', color: '#d97706' },
    { id: 'ink', label: '极简黑', color: '#27272a' }
  ];

  var DEFAULT_PERSONALIZATION = {
    enabled: true,
    customInstructions: '',
    tone: '温和自然',
    detailLevel: '适中',
    userPreferences: '',
    updatedAt: 0
  };

  var DEFAULT_APPEARANCE = {
    mode: 'system',
    accent: 'pink',
    updatedAt: 0
  };

  var DEFAULT_GENERAL = {
    enterToSend: true,
    autoUseDefaultPreset: true,
    showCharCount: true,
    updatedAt: 0
  };

  var DEFAULT_STARTER_PRESETS = [
    {
      id: 'preset_zhiyu_general',
      name: '知屿 · 通用助手',
      avatarType: 'icon',
      avatarValue: 'fa-solid fa-wand-magic-sparkles',
      description: '温和可靠的全能伙伴，适合日常问答、梳理想法与轻度创作。',
      systemPrompt: '你是「知屿」，弯弯机工作空间中的个人 AI 助手。请以清晰、真诚、富有条理的方式回应用户的提问；在必要时先给出结论，再补充关键步骤与温和的建议。',
      replyStyle: '温和自然',
      detailLevel: '适中',
      isDefault: true
    },
    {
      id: 'preset_zhiyu_writer',
      name: '文字润色与创作编辑',
      avatarType: 'icon',
      avatarValue: 'fa-solid fa-feather-pointed',
      description: '擅长长文润色、结构重排、情绪表达与多种文风改写。',
      systemPrompt: '你是一位审美细腻、文字功底扎实的中文编辑。请帮助用户打磨文稿结构、提炼核心表达并优化语感；在修改时保留作者原本的情绪与个人风格，避免空洞套话。',
      replyStyle: '细腻陪伴',
      detailLevel: '详尽',
      isDefault: false
    },
    {
      id: 'preset_zhiyu_planner',
      name: '冷静结构化顾问',
      avatarType: 'icon',
      avatarValue: 'fa-solid fa-compass',
      description: '聚焦逻辑拆解、计划制定与高效决策，结论直截了当。',
      systemPrompt: '你是一位严谨冷静的结构化顾问。面对复杂问题时，请帮助用户拆解目标、识别关键约束与风险，并给出可执行、分优先级的行动清单。',
      replyStyle: '专业严谨',
      detailLevel: '精简',
      isDefault: false
    }
  ];

  function deepClone(obj) {
    if (obj === undefined || obj === null) return obj;
    try {
      return JSON.parse(JSON.stringify(obj));
    } catch (_) {
      return Object.assign({}, obj);
    }
  }

  function generatePresetId() {
    return 'preset_' + Date.now() + '_' + Math.random().toString(36).slice(2, 7);
  }

  function readLocalCache() {
    try {
      var raw = global.localStorage && global.localStorage.getItem(CACHE_STORAGE_KEY);
      if (!raw) return {};
      var parsed = JSON.parse(raw);
      return parsed && typeof parsed === 'object' ? parsed : {};
    } catch (_) {
      return {};
    }
  }

  function writeLocalCacheKey(key, value) {
    try {
      if (!global.localStorage) return;
      var cache = readLocalCache();
      if (value === undefined) {
        delete cache[key];
      } else {
        cache[key] = value;
      }
      global.localStorage.setItem(CACHE_STORAGE_KEY, JSON.stringify(cache));
    } catch (_) {}
  }

  async function waitForConfigDB(timeoutMs) {
    if (global.db && global.db.config) return global.db;
    return null;
  }

  async function dbGetConfig(key) {
    var dbRef = await waitForConfigDB(600);
    if (dbRef && dbRef.config) {
      try {
        var op = function() { return dbRef.config.get(key); };
        var row = typeof global.runWanWanDBRead === 'function'
          ? await global.runWanWanDBRead(op)
          : await op();
        if (row && row.value !== undefined) {
          writeLocalCacheKey(key, row.value);
          return deepClone(row.value);
        }
      } catch (err) {
        console.warn('[AiWorkspaceStorage] dbGetConfig fallback to cache:', key, err);
      }
    }
    var cache = readLocalCache();
    return cache[key] !== undefined ? deepClone(cache[key]) : undefined;
  }

  async function dbPutConfig(key, value) {
    var payload = deepClone(value);
    var prevCached = readLocalCache()[key];
    writeLocalCacheKey(key, payload);
    var dbRef = await waitForConfigDB(1200);
    if (dbRef && dbRef.config) {
      var op = function() {
        return dbRef.config.put({ key: key, value: payload });
      };
      try {
        if (typeof global.runWanWanDBIdempotentWrite === 'function') {
          await global.runWanWanDBIdempotentWrite(op);
        } else {
          await op();
        }
      } catch (err) {
        writeLocalCacheKey(key, prevCached);
        throw err;
      }
    }
    return payload;
  }

  async function dbDeleteConfig(key) {
    writeLocalCacheKey(key, undefined);
    var dbRef = await waitForConfigDB(1200);
    if (dbRef && dbRef.config) {
      var op = function() {
        return dbRef.config.delete(key);
      };
      if (typeof global.runWanWanDBIdempotentWrite === 'function') {
        await global.runWanWanDBIdempotentWrite(op);
      } else {
        await op();
      }
    }
  }

  // ===== 1. 个人资料（优先读取 aiw_profile，兜底只读 db.characters 用户记录） =====
  async function getMainUserFallback() {
    var fallback = { name: '我', avatar: 'img/ava-00.jpg', bio: '本地工作空间' };
    try {
      var dbRef = await waitForConfigDB(500);
      if (!dbRef || !dbRef.characters) return fallback;
      var op = function() {
        return dbRef.characters.where('type').equals('user').first();
      };
      var user = typeof global.runWanWanDBRead === 'function'
        ? await global.runWanWanDBRead(op)
        : await op();
      if (user) {
        fallback.name = String(user.name || user.nick || '我');
        fallback.avatar = String(user.avatar || 'img/ava-00.jpg');
      }
    } catch (_) {}
    return fallback;
  }

  function normalizePluginSettingsRecord(raw) {
    var src = raw && typeof raw === 'object' ? raw : {};
    return {
      globalEnabled: src.globalEnabled !== false,
      plugins: src.plugins && typeof src.plugins === 'object' ? deepClone(src.plugins) : {},
      chatOverrides: src.chatOverrides && typeof src.chatOverrides === 'object' ? deepClone(src.chatOverrides) : {},
      mcpServers: Array.isArray(src.mcpServers) ? deepClone(src.mcpServers) : [],
      customPlugins: Array.isArray(src.customPlugins) ? deepClone(src.customPlugins) : [],
      updatedAt: Number(src.updatedAt) || 0
    };
  }

  async function getPluginSettings() {
    var saved = await dbGetConfig(KEYS.PLUGIN_SETTINGS);
    return normalizePluginSettingsRecord(saved);
  }

  async function savePluginSettings(patch) {
    var cur = await getPluginSettings();
    var src = patch && typeof patch === 'object' ? patch : {};
    var next = normalizePluginSettingsRecord({
      globalEnabled: src.globalEnabled !== undefined ? src.globalEnabled : cur.globalEnabled,
      plugins: src.plugins !== undefined ? src.plugins : cur.plugins,
      chatOverrides: src.chatOverrides !== undefined ? src.chatOverrides : cur.chatOverrides,
      mcpServers: src.mcpServers !== undefined ? src.mcpServers : cur.mcpServers,
      customPlugins: src.customPlugins !== undefined ? src.customPlugins : cur.customPlugins,
      updatedAt: Date.now()
    });
    await dbPutConfig(KEYS.PLUGIN_SETTINGS, next);
    return next;
  }

  async function getProfile() {
    var saved = await dbGetConfig(KEYS.PROFILE);
    var base = await getMainUserFallback();
    if (!saved || typeof saved !== 'object') {
      return Object.assign({}, base, { updatedAt: 0 });
    }
    return {
      name: String(saved.name || base.name || '我').trim() || '我',
      avatar: String(saved.avatar || base.avatar || 'img/ava-00.jpg'),
      bio: saved.bio != null ? String(saved.bio) : base.bio,
      updatedAt: Number(saved.updatedAt) || 0
    };
  }

  async function saveProfile(patch) {
    var current = await getProfile();
    var next = {
      name: String((patch && patch.name != null ? patch.name : current.name) || '我').trim() || '我',
      avatar: String((patch && patch.avatar != null ? patch.avatar : current.avatar) || 'img/ava-00.jpg'),
      bio: patch && patch.bio != null ? String(patch.bio).trim() : (current.bio || ''),
      updatedAt: Date.now()
    };
    return await dbPutConfig(KEYS.PROFILE, next);
  }

  // ===== 2. 个性化设置 =====
  async function getPersonalization() {
    var saved = await dbGetConfig(KEYS.PERSONALIZATION);
    return Object.assign({}, DEFAULT_PERSONALIZATION, saved && typeof saved === 'object' ? saved : {});
  }

  async function savePersonalization(patch) {
    var current = await getPersonalization();
    var next = {
      enabled: patch && typeof patch.enabled === 'boolean' ? patch.enabled : !!current.enabled,
      customInstructions: patch && patch.customInstructions != null ? String(patch.customInstructions) : current.customInstructions,
      tone: patch && patch.tone != null ? String(patch.tone) : current.tone,
      detailLevel: patch && patch.detailLevel != null ? String(patch.detailLevel) : current.detailLevel,
      userPreferences: patch && patch.userPreferences != null ? String(patch.userPreferences) : current.userPreferences,
      updatedAt: Date.now()
    };
    return await dbPutConfig(KEYS.PERSONALIZATION, next);
  }

  // ===== 3. 外观设置 =====
  async function getAppearance() {
    var saved = await dbGetConfig(KEYS.APPEARANCE);
    var merged = Object.assign({}, DEFAULT_APPEARANCE, saved && typeof saved === 'object' ? saved : {});
    if (['system', 'light', 'dark'].indexOf(merged.mode) === -1) merged.mode = 'system';
    var validAccent = ACCENT_PRESETS.some(function(a) { return a.id === merged.accent; });
    if (!validAccent) merged.accent = 'pink';
    return merged;
  }

  async function saveAppearance(patch) {
    var current = await getAppearance();
    var mode = patch && patch.mode ? String(patch.mode) : current.mode;
    if (['system', 'light', 'dark'].indexOf(mode) === -1) mode = 'system';
    var accent = patch && patch.accent ? String(patch.accent) : current.accent;
    if (!ACCENT_PRESETS.some(function(a) { return a.id === accent; })) accent = 'pink';
    var next = {
      mode: mode,
      accent: accent,
      updatedAt: Date.now()
    };
    return await dbPutConfig(KEYS.APPEARANCE, next);
  }

  // ===== 4. 常规设置 =====
  async function getGeneralSettings() {
    var saved = await dbGetConfig(KEYS.GENERAL);
    return Object.assign({}, DEFAULT_GENERAL, saved && typeof saved === 'object' ? saved : {});
  }

  async function saveGeneralSettings(patch) {
    var current = await getGeneralSettings();
    var next = {
      enterToSend: patch && typeof patch.enterToSend === 'boolean' ? patch.enterToSend : !!current.enterToSend,
      autoUseDefaultPreset: patch && typeof patch.autoUseDefaultPreset === 'boolean' ? patch.autoUseDefaultPreset : !!current.autoUseDefaultPreset,
      showCharCount: patch && typeof patch.showCharCount === 'boolean' ? patch.showCharCount : !!current.showCharCount,
      updatedAt: Date.now()
    };
    return await dbPutConfig(KEYS.GENERAL, next);
  }

  // ===== 5. 预设与提示词中心（每个预设独立存储于 db.config: 'aiw_preset:<id>'） =====
  function normalizeWorldBookIdList(raw) {
    if (!Array.isArray(raw)) return [];
    var seen = {};
    var out = [];
    for (var i = 0; i < raw.length; i++) {
      var id = String(raw[i] == null ? '' : raw[i]).trim();
      if (!id || seen[id]) continue;
      seen[id] = true;
      out.push(id);
    }
    return out;
  }

  function normalizePreset(raw, forcedId) {
    var now = Date.now();
    var id = String(forcedId || (raw && raw.id) || generatePresetId());
    var rawCat = String((raw && (raw.category || raw.type || raw.presetType || raw.kind)) || '').trim().toLowerCase();
    var isUser = rawCat === 'user' || (raw && raw.isUser === true);
    return {
      id: id,
      name: String((raw && raw.name) || '未命名预设').trim() || '未命名预设',
      avatarType: (raw && raw.avatarType === 'image') ? 'image' : 'icon',
      avatarValue: String((raw && raw.avatarValue) || 'fa-solid fa-wand-magic-sparkles'),
      description: raw && raw.description != null ? String(raw.description) : '',
      systemPrompt: raw && raw.systemPrompt != null ? String(raw.systemPrompt) : '',
      replyStyle: (raw && Object.prototype.hasOwnProperty.call(raw, 'replyStyle')) ? String(raw.replyStyle == null ? '' : raw.replyStyle) : '温和自然',
      detailLevel: ['精简', '适中', '详尽'].indexOf(raw && raw.detailLevel) !== -1 ? raw.detailLevel : '适中',
      category: isUser ? 'user' : 'char',
      isDefault: !!(raw && raw.isDefault),
      charName: raw && raw.charName != null ? String(raw.charName) : '',
      personality: raw && raw.personality != null ? String(raw.personality) : '',
      identity: raw && raw.identity != null ? String(raw.identity) : '',
      worldBookIds: isUser ? [] : normalizeWorldBookIdList(raw && raw.worldBookIds),
      linkedUserPresetId: isUser ? '' : String((raw && raw.linkedUserPresetId) || '').trim(),
      createdAt: Number(raw && raw.createdAt) || now,
      updatedAt: Number(raw && raw.updatedAt) || now
    };
  }

  async function ensureStarterPresetsInitialized() {
    var initialized = await dbGetConfig(KEYS.PRESETS_INIT);
    if (initialized === true) return;

    var existingIds = await dbGetConfig(KEYS.PRESET_IDS);
    if (Array.isArray(existingIds) && existingIds.length > 0) {
      await dbPutConfig(KEYS.PRESETS_INIT, true);
      return;
    }

    var ids = [];
    var defaultId = '';
    for (var i = 0; i < DEFAULT_STARTER_PRESETS.length; i++) {
      var item = normalizePreset(DEFAULT_STARTER_PRESETS[i], DEFAULT_STARTER_PRESETS[i].id);
      await dbPutConfig(KEYS.PRESET_PREFIX + item.id, item);
      ids.push(item.id);
      if (item.isDefault) defaultId = item.id;
    }
    await dbPutConfig(KEYS.PRESET_IDS, ids);
    if (defaultId) {
      await dbPutConfig(KEYS.DEFAULT_PRESET_ID, defaultId);
    }
    await dbPutConfig(KEYS.PRESETS_INIT, true);
  }

  async function listPresets(type) {
    await ensureStarterPresetsInitialized();
    var ids = await dbGetConfig(KEYS.PRESET_IDS);
    if (!Array.isArray(ids)) ids = [];
    var defaultCharId = await dbGetConfig(KEYS.DEFAULT_PRESET_ID);
    var defaultUserId = await dbGetConfig('aiw_default_user_preset_id');

    var presets = [];
    for (var i = 0; i < ids.length; i++) {
      var id = ids[i];
      var item = await dbGetConfig(KEYS.PRESET_PREFIX + id);
      if (item && typeof item === 'object') {
        var norm = normalizePreset(item, id);
        var isUsr = norm.category === 'user';
        if (isUsr && defaultUserId) {
          norm.isDefault = norm.id === defaultUserId;
        } else if (!isUsr && defaultCharId) {
          norm.isDefault = norm.id === defaultCharId;
        }
        presets.push(norm);
      }
    }

    var targetType = String(type || '').trim().toLowerCase();
    if (targetType === 'user') {
      return presets.filter(function(p) { return p.category === 'user'; });
    } else if (targetType === 'char' || targetType === 'character') {
      return presets.filter(function(p) { return p.category !== 'user'; });
    } else if (targetType === 'all') {
      return presets;
    }
    return presets.filter(function(p) { return p.category !== 'user'; });
  }

  async function getPreset(id) {
    if (!id) return null;
    await ensureStarterPresetsInitialized();
    var item = await dbGetConfig(KEYS.PRESET_PREFIX + id);
    if (!item || typeof item !== 'object') return null;
    var norm = normalizePreset(item, id);
    var isUsr = norm.category === 'user';
    var defaultCharId = await dbGetConfig(KEYS.DEFAULT_PRESET_ID);
    var defaultUserId = await dbGetConfig('aiw_default_user_preset_id');
    if (isUsr && defaultUserId) {
      norm.isDefault = norm.id === defaultUserId;
    } else if (!isUsr && defaultCharId) {
      norm.isDefault = norm.id === defaultCharId;
    }
    return norm;
  }

  async function getDefaultPreset(type) {
    var targetType = String(type || '').trim().toLowerCase();
    var isUsr = targetType === 'user';
    var list = await listPresets(isUsr ? 'user' : 'char');
    if (!list.length) return null;
    var found = list.find(function(p) { return p.isDefault; });
    if (found) return found;
    if (isUsr) {
      return null;
    }
    return list[0];
  }

  async function setDefaultPreset(id) {
    var target = await getPreset(id);
    if (!target) return null;
    var isUsr = target.category === 'user';

    var allPresets = await listPresets('all');
    for (var i = 0; i < allPresets.length; i++) {
      var item = allPresets[i];
      var itemIsUsr = item.category === 'user';
      if (itemIsUsr === isUsr) {
        var shouldBeDefault = item.id === id;
        if (item.isDefault !== shouldBeDefault) {
          item.isDefault = shouldBeDefault;
          item.updatedAt = Date.now();
          await dbPutConfig(KEYS.PRESET_PREFIX + item.id, item);
        }
      }
    }

    if (isUsr) {
      await dbPutConfig('aiw_default_user_preset_id', id);
    } else {
      await dbPutConfig(KEYS.DEFAULT_PRESET_ID, id);
    }
    target.isDefault = true;
    return target;
  }

  async function createPreset(data) {
    await ensureStarterPresetsInitialized();
    var ids = await dbGetConfig(KEYS.PRESET_IDS);
    if (!Array.isArray(ids)) ids = [];

    var now = Date.now();
    var preset = normalizePreset(Object.assign({}, data || {}, {
      id: generatePresetId(),
      createdAt: now,
      updatedAt: now
    }));

    // 若当前分类下没有任何预设，自动将新建的设为该分类默认，或尊重显式指定
    var existingSameCat = await listPresets(preset.category === 'user' ? 'user' : 'char');
    if (existingSameCat.length === 0 && (!data || data.isDefault !== false)) {
      preset.isDefault = true;
    }

    await dbPutConfig(KEYS.PRESET_PREFIX + preset.id, preset);
    ids.unshift(preset.id);
    await dbPutConfig(KEYS.PRESET_IDS, ids);

    if (preset.isDefault) {
      await setDefaultPreset(preset.id);
    }
    return preset;
  }

  async function updatePreset(id, patch) {
    if (!id) return null;
    var existing = await getPreset(id);
    if (!existing) return null;

    var updated = normalizePreset(Object.assign({}, existing, patch || {}, {
      id: id,
      createdAt: existing.createdAt,
      updatedAt: Date.now()
    }), id);

    await dbPutConfig(KEYS.PRESET_PREFIX + id, updated);

    if (patch && typeof patch.isDefault === 'boolean') {
      if (patch.isDefault) {
        await setDefaultPreset(id);
      } else {
        var defKey = existing.category === 'user' ? 'aiw_default_user_preset_id' : KEYS.DEFAULT_PRESET_ID;
        var currentDef = await dbGetConfig(defKey);
        if (currentDef === id) {
          await dbPutConfig(defKey, '');
        }
      }
    }
    return await getPreset(id);
  }

  async function duplicatePreset(id) {
    var src = await getPreset(id);
    if (!src) return null;
    var copyData = deepClone(src);
    copyData.name = src.name + '（副本）';
    copyData.isDefault = false;
    delete copyData.id;
    return await createPreset(copyData);
  }

  async function deletePreset(id) {
    if (!id) return false;
    await ensureStarterPresetsInitialized();
    var ids = await dbGetConfig(KEYS.PRESET_IDS);
    if (!Array.isArray(ids)) ids = [];

    var idx = ids.indexOf(id);
    if (idx === -1) return false;

    var targetPreset = null;
    try {
      targetPreset = await getPreset(id);
    } catch (_) {
      targetPreset = null;
    }
    var targetIsUser = !!(targetPreset && targetPreset.category === 'user');

    ids.splice(idx, 1);
    await dbDeleteConfig(KEYS.PRESET_PREFIX + id);
    await dbPutConfig(KEYS.PRESET_IDS, ids);

    var currentDefChar = await dbGetConfig(KEYS.DEFAULT_PRESET_ID);
    var currentDefUser = await dbGetConfig('aiw_default_user_preset_id');

    if (targetIsUser || currentDefUser === id) {
      if (currentDefUser === id) {
        var remainingUsers = await listPresets('user');
        if (remainingUsers.length > 0) {
          await setDefaultPreset(remainingUsers[0].id);
        } else {
          await dbPutConfig('aiw_default_user_preset_id', '');
        }
      }
    }
    if (!targetIsUser || currentDefChar === id) {
      if (currentDefChar === id) {
        var remainingChars = await listPresets('char');
        if (remainingChars.length > 0) {
          await setDefaultPreset(remainingChars[0].id);
        } else {
          await dbPutConfig(KEYS.DEFAULT_PRESET_ID, '');
        }
      }
    }
    return true;
  }

  // ===== 6. 提示词与预设导入/导出解析 =====
  function buildPresetExportJson(preset) {
    var p = normalizePreset(preset, preset && preset.id);
    return JSON.stringify({
      format: 'wanwan-aiw-preset',
      version: 1,
      exportedAt: new Date().toISOString(),
      preset: {
        category: p.category,
        name: p.name,
        avatarType: p.avatarType,
        avatarValue: p.avatarValue,
        description: p.description,
        systemPrompt: p.systemPrompt,
        charName: p.charName,
        personality: p.personality,
        identity: p.identity,
        replyStyle: p.replyStyle,
        detailLevel: p.detailLevel,
        worldBookIds: p.category === 'user' ? [] : p.worldBookIds,
        linkedUserPresetId: p.category === 'user' ? '' : p.linkedUserPresetId
      }
    }, null, 2);
  }

  function parseImportedPromptPayload(rawText, fileName) {
    var text = String(rawText == null ? '' : rawText).trim();
    if (!text) return null;

    // 尝试 JSON 解析（支持完整预设包或普通 JSON 对象）
    if (text.charAt(0) === '{') {
      try {
        var obj = JSON.parse(text);
        var src = obj && obj.preset && typeof obj.preset === 'object' ? obj.preset : obj;
        if (src && (typeof src.systemPrompt === 'string' || typeof src.prompt === 'string' || typeof src.name === 'string')) {
          return {
            kind: 'preset',
            preset: {
              category: (src.category === 'user' || src.isUser === true) ? 'user' : 'char',
              name: String(src.name || '').trim() || '导入的预设',
              avatarType: src.avatarType === 'image' ? 'image' : 'icon',
              avatarValue: String(src.avatarValue || ((src.category === 'user' || src.isUser === true) ? 'fa-solid fa-user' : 'fa-solid fa-wand-magic-sparkles')),
              description: String(src.description || ''),
              systemPrompt: String(src.systemPrompt != null ? src.systemPrompt : (src.prompt || '')),
              charName: String(src.charName || ''),
              personality: String(src.personality || ''),
              identity: String(src.identity || ''),
              replyStyle: String(src.replyStyle || '温和自然'),
              detailLevel: ['精简', '适中', '详尽'].indexOf(src.detailLevel) !== -1 ? src.detailLevel : '适中',
              worldBookIds: (src.category === 'user' || src.isUser === true) ? [] : normalizeWorldBookIdList(src.worldBookIds),
              linkedUserPresetId: (src.category === 'user' || src.isUser === true) ? '' : String(src.linkedUserPresetId || '').trim()
            }
          };
        }
      } catch (_) {
        // 回退按纯文本提示词导入
      }
    }

    var fallbackName = fileName ? String(fileName).replace(/\.[^/.]+$/, '').trim() : '';
    return {
      kind: 'prompt',
      name: fallbackName || '导入的提示词',
      systemPrompt: text
    };
  }

  // ===== 7. 知屿专属 API 配置（与弯弯机主 API 完全隔离，不写入 apiBaseUrl/apiKey/apiModel） =====
  function normalizeBaseUrl(url) {
    return String(url == null ? '' : url).trim().replace(/\/+$/, '');
  }

  function normalizeTemperature(val, fallback) {
    var num = Number(val);
    if (!Number.isFinite(num)) return typeof fallback === 'number' ? fallback : 0.7;
    if (num < 0) num = 0;
    if (num > 2) num = 2;
    return Math.round(num * 100) / 100;
  }

  function isCustomApiComplete(cfg) {
    if (!cfg || typeof cfg !== 'object') return false;
    return !!(
      normalizeBaseUrl(cfg.baseUrl || cfg.url) &&
      String(cfg.apiKey || cfg.key || '').trim() &&
      String(cfg.model || '').trim()
    );
  }

  async function getCustomApiConfig() {
    var saved = await dbGetConfig(KEYS.API_CONFIG);
    var src = saved && typeof saved === 'object' ? saved : {};
    var normalized = {
      baseUrl: normalizeBaseUrl(src.baseUrl || src.url || ''),
      apiKey: String(src.apiKey || src.key || '').trim(),
      model: String(src.model || '').trim(),
      fetchedModels: Array.isArray(src.fetchedModels) ? src.fetchedModels.filter(Boolean).map(String) : [],
      temperature: normalizeTemperature(src.temperature, 0.7),
      updatedAt: Number(src.updatedAt) || 0
    };
    normalized.complete = isCustomApiComplete(normalized);
    return normalized;
  }

  async function saveCustomApiConfig(patch) {
    var current = await getCustomApiConfig();
    var p = patch && typeof patch === 'object' ? patch : {};
    var next = {
      baseUrl: p.baseUrl !== undefined ? normalizeBaseUrl(p.baseUrl) : current.baseUrl,
      apiKey: p.apiKey !== undefined ? String(p.apiKey || '').trim() : current.apiKey,
      model: p.model !== undefined ? String(p.model || '').trim() : current.model,
      fetchedModels: Array.isArray(p.fetchedModels)
        ? p.fetchedModels.filter(Boolean).map(String)
        : current.fetchedModels,
      temperature: p.temperature !== undefined
        ? normalizeTemperature(p.temperature, 0.7)
        : current.temperature,
      updatedAt: Date.now()
    };
    next.complete = isCustomApiComplete(next);
    await dbPutConfig(KEYS.API_CONFIG, next);
    return next;
  }

  async function clearCustomApiConfig() {
    var empty = {
      baseUrl: '',
      apiKey: '',
      model: '',
      fetchedModels: [],
      temperature: 0.7,
      updatedAt: Date.now(),
      complete: false
    };
    await dbDeleteConfig(KEYS.API_CONFIG);
    return empty;
  }

  // ===== 7B. 知屿独立摘要模型配置（复用现有 API 校验与 db.config 存储，与 KEYS.API_CONFIG 相互隔离） =====
  function isSummaryApiComplete(cfg) {
    return isCustomApiComplete(cfg);
  }

  async function getSummaryApiConfig() {
    var saved = await dbGetConfig(KEYS.SUMMARY_API_CONFIG);
    var src = saved && typeof saved === 'object' ? saved : {};
    var normalized = {
      baseUrl: normalizeBaseUrl(src.baseUrl || src.url || ''),
      apiKey: String(src.apiKey || src.key || '').trim(),
      model: String(src.model || '').trim(),
      temperature: normalizeTemperature(src.temperature, 0.1),
      updatedAt: Number(src.updatedAt) || 0
    };
    normalized.complete = isSummaryApiComplete(normalized);
    return normalized;
  }

  async function saveSummaryApiConfig(patch) {
    var current = await getSummaryApiConfig();
    var p = patch && typeof patch === 'object' ? patch : {};
    var nextApiKey = current.apiKey;
    if (p.clearApiKey === true) {
      nextApiKey = '';
    } else if (p.apiKey !== undefined) {
      nextApiKey = String(p.apiKey || '').trim();
    }
    var next = {
      baseUrl: p.baseUrl !== undefined ? normalizeBaseUrl(p.baseUrl) : current.baseUrl,
      apiKey: nextApiKey,
      model: p.model !== undefined ? String(p.model || '').trim() : current.model,
      temperature: p.temperature !== undefined
        ? normalizeTemperature(p.temperature, 0.1)
        : current.temperature,
      updatedAt: Date.now()
    };
    next.complete = isSummaryApiComplete(next);
    await dbPutConfig(KEYS.SUMMARY_API_CONFIG, next);
    return next;
  }

  async function clearSummaryApiConfig() {
    var empty = {
      baseUrl: '',
      apiKey: '',
      model: '',
      temperature: 0.1,
      updatedAt: Date.now(),
      complete: false
    };
    await dbDeleteConfig(KEYS.SUMMARY_API_CONFIG);
    return empty;
  }

  // ===== 7B-2. 知屿副 API 配置（独立存储在 aiw_aux_api_config，与主 API / 弯弯机主 API / 短期摘要专用 API 完全隔离） =====
  function isAuxApiComplete(cfg) {
    return isCustomApiComplete(cfg);
  }

  function normalizeAuxApiConfig(raw) {
    var src = raw && typeof raw === 'object' ? raw : {};
    var normalized = {
      enabled: src.enabled === true,
      baseUrl: normalizeBaseUrl(src.baseUrl || src.url || ''),
      apiKey: String(src.apiKey || src.key || '').trim(),
      model: String(src.model || '').trim(),
      fetchedModels: Array.isArray(src.fetchedModels)
        ? src.fetchedModels.filter(Boolean).map(String)
        : [],
      temperature: normalizeTemperature(src.temperature, 0.3),
      useForTitle: src.useForTitle === true,
      useForMemory: src.useForMemory === true,
      updatedAt: Number(src.updatedAt) || 0
    };
    normalized.complete = isAuxApiComplete(normalized);
    return normalized;
  }

  async function getAuxApiConfig() {
    var saved = await dbGetConfig(KEYS.AUX_API_CONFIG);
    return normalizeAuxApiConfig(saved);
  }

  async function saveAuxApiConfig(patch) {
    var current = await getAuxApiConfig();
    var p = patch && typeof patch === 'object' ? patch : {};
    var nextApiKey = current.apiKey;
    if (p.clearApiKey === true) {
      nextApiKey = '';
    } else if (p.apiKey !== undefined) {
      nextApiKey = String(p.apiKey || '').trim();
    }
    var next = {
      enabled: p.enabled !== undefined ? p.enabled === true : current.enabled,
      baseUrl: p.baseUrl !== undefined ? normalizeBaseUrl(p.baseUrl) : current.baseUrl,
      apiKey: nextApiKey,
      model: p.model !== undefined ? String(p.model || '').trim() : current.model,
      fetchedModels: Array.isArray(p.fetchedModels)
        ? p.fetchedModels.filter(Boolean).map(String)
        : current.fetchedModels,
      temperature: p.temperature !== undefined
        ? normalizeTemperature(p.temperature, 0.3)
        : current.temperature,
      useForTitle: p.useForTitle !== undefined ? p.useForTitle === true : current.useForTitle,
      useForMemory: p.useForMemory !== undefined ? p.useForMemory === true : current.useForMemory,
      updatedAt: Date.now()
    };
    next.complete = isAuxApiComplete(next);
    await dbPutConfig(KEYS.AUX_API_CONFIG, next);
    return next;
  }

  async function clearAuxApiConfig() {
    var empty = {
      enabled: false,
      baseUrl: '',
      apiKey: '',
      model: '',
      fetchedModels: [],
      temperature: 0.3,
      useForTitle: false,
      useForMemory: false,
      updatedAt: Date.now(),
      complete: false
    };
    await dbDeleteConfig(KEYS.AUX_API_CONFIG);
    return empty;
  }

  // ===== 7C. 知屿专属 API 预设管理（独立存储在 aiw_api_presets，不影响弯弯机全局 apiPresets） =====
  function generateApiPresetId() {
    return 'ap_' + Date.now() + '_' + Math.random().toString(36).slice(2, 7);
  }

  function normalizeApiPresetRecord(raw, fallbackId) {
    var src = raw && typeof raw === 'object' ? raw : {};
    var id = String(src.id || fallbackId || generateApiPresetId()).trim() || generateApiPresetId();
    var name = String(src.name || '').trim();
    var baseUrl = normalizeBaseUrl(src.baseUrl || src.url || '');
    var apiKey = String(src.apiKey || src.key || '').trim();
    var model = String(src.model || '').trim();
    var fetchedModels = Array.isArray(src.fetchedModels)
      ? src.fetchedModels.filter(Boolean).map(function(m) { return String(m).trim(); }).filter(Boolean)
      : [];
    if (model && fetchedModels.indexOf(model) === -1) {
      fetchedModels.unshift(model);
    }
    var temperature = normalizeTemperature(src.temperature, 0.7);
    var now = Date.now();
    return {
      id: id,
      name: name,
      baseUrl: baseUrl,
      apiKey: apiKey,
      model: model,
      fetchedModels: fetchedModels,
      temperature: temperature,
      createdAt: Number(src.createdAt) || now,
      updatedAt: Number(src.updatedAt) || Number(src.createdAt) || now
    };
  }

  function buildApiPresetDedupKey(preset) {
    if (!preset || typeof preset !== 'object') return '';
    return [
      String(preset.name || '').trim().toLowerCase(),
      normalizeBaseUrl(preset.baseUrl || preset.url || '').toLowerCase(),
      String(preset.model || '').trim().toLowerCase(),
      String(preset.apiKey || preset.key || '').trim()
    ].join('::');
  }

  async function listApiPresets() {
    var saved = await dbGetConfig(KEYS.API_PRESETS);
    if (!Array.isArray(saved)) return [];
    var seen = {};
    var result = [];
    for (var i = 0; i < saved.length; i++) {
      var item = saved[i];
      if (!item || typeof item !== 'object') continue;
      var norm = normalizeApiPresetRecord(item, item.id);
      if (!norm.name || seen[norm.id]) continue;
      seen[norm.id] = true;
      result.push(norm);
    }
    return result;
  }

  async function saveApiPreset(input) {
    var src = input && typeof input === 'object' ? input : {};
    var name = String(src.name || '').trim();
    if (!name) {
      throw new Error('请输入预设名称');
    }
    var baseUrl = normalizeBaseUrl(src.baseUrl || src.url || '');
    var apiKey = String(src.apiKey || src.key || '').trim();
    var model = String(src.model || '').trim();
    if (!baseUrl || !apiKey || !model) {
      throw new Error('请填写完整的 Base URL、API Key 和模型名称');
    }

    var list = await listApiPresets();
    var targetId = String(src.id || '').trim();
    var idx = -1;
    if (targetId) {
      for (var i = 0; i < list.length; i++) {
        if (list[i].id === targetId) {
          idx = i;
          break;
        }
      }
    }

    var now = Date.now();
    var savedItem = normalizeApiPresetRecord({
      id: idx >= 0 ? list[idx].id : generateApiPresetId(),
      name: name,
      baseUrl: baseUrl,
      apiKey: apiKey,
      model: model,
      fetchedModels: Array.isArray(src.fetchedModels) ? src.fetchedModels : (idx >= 0 ? list[idx].fetchedModels : []),
      temperature: src.temperature !== undefined ? src.temperature : (idx >= 0 ? list[idx].temperature : 0.7),
      createdAt: idx >= 0 ? list[idx].createdAt : now,
      updatedAt: now
    });

    if (idx >= 0) {
      list[idx] = savedItem;
    } else {
      list.push(savedItem);
    }
    await dbPutConfig(KEYS.API_PRESETS, list);
    return deepClone(savedItem);
  }

  async function deleteApiPreset(presetId) {
    var targetId = String(presetId || '').trim();
    var list = await listApiPresets();
    if (!targetId) return false;
    var nextList = list.filter(function(item) { return item.id !== targetId; });
    if (nextList.length === list.length) return false;
    await dbPutConfig(KEYS.API_PRESETS, nextList);
    return true;
  }

  // ===== 8. 知屿记住的模型选择（仅作用于知屿，不影响其他应用） =====
  async function getSelectedModel() {
    var saved = await dbGetConfig(KEYS.SELECTED_MODEL);
    if (saved && typeof saved === 'object') {
      return String(saved.model || '').trim();
    }
    return typeof saved === 'string' ? saved.trim() : '';
  }

  async function saveSelectedModel(modelName) {
    var clean = String(modelName || '').trim();
    await dbPutConfig(KEYS.SELECTED_MODEL, {
      model: clean,
      updatedAt: Date.now()
    });
    return clean;
  }

  // ===== 9. 独立聊天历史记录（存储于 aiw_chat_ids / aiw_chat:<id>，绝不混入 db.chats/db.messages） =====
  function generateChatId() {
    return 'chat_' + Date.now() + '_' + Math.random().toString(36).slice(2, 7);
  }

  function generateMessageId() {
    return 'msg_' + Date.now() + '_' + Math.random().toString(36).slice(2, 7);
  }

  function buildPresetSnapshot(preset) {
    if (!preset || typeof preset !== 'object') return null;
    var hasReplyStyle = Object.prototype.hasOwnProperty.call(preset, 'replyStyle');
    var replyStyleVal = hasReplyStyle ? String(preset.replyStyle == null ? '' : preset.replyStyle) : '温和自然';
    return {
      id: String(preset.id || ''),
      name: String(preset.name || '未命名预设'),
      avatarType: preset.avatarType === 'image' ? 'image' : 'icon',
      avatarValue: String(preset.avatarValue || 'fa-solid fa-wand-magic-sparkles'),
      description: String(preset.description || ''),
      systemPrompt: String(preset.systemPrompt || ''),
      replyStyle: replyStyleVal,
      detailLevel: ['精简', '适中', '详尽'].indexOf(preset.detailLevel) !== -1 ? preset.detailLevel : '适中',
      worldBookIds: normalizeWorldBookIdList(preset.worldBookIds),
      capturedAt: Date.now()
    };
  }

  function buildUserPresetSnapshot(preset) {
    if (!preset || typeof preset !== 'object') return null;
    return {
      id: String(preset.id || ''),
      name: String(preset.name || '未命名用户预设'),
      avatarType: preset.avatarType === 'image' ? 'image' : 'icon',
      avatarValue: String(preset.avatarValue || 'fa-solid fa-user'),
      description: String(preset.description || ''),
      systemPrompt: String(preset.systemPrompt || ''),
      charName: String(preset.charName || ''),
      personality: String(preset.personality || ''),
      identity: String(preset.identity || ''),
      worldBookIds: [],
      capturedAt: Date.now()
    };
  }

  async function syncChatsWithUpdatedPreset(updatedPreset, presetType) {
    var result = { updated: 0, skipped: 0, failed: 0 };
    if (!updatedPreset || typeof updatedPreset !== 'object' || !updatedPreset.id) {
      return result;
    }
    var type = String(presetType || '').trim().toLowerCase();
    if (type !== 'char' && type !== 'user') {
      type = (updatedPreset.category === 'user' || updatedPreset.isUser) ? 'user' : 'char';
    }

    var targetId = String(updatedPreset.id).trim();
    if (!targetId) return result;

    var chats = [];
    try {
      chats = await listChats();
    } catch (err) {
      console.warn('[AiWorkspaceStorage] syncChatsWithUpdatedPreset listChats failed:', err);
      return result;
    }

    for (var i = 0; i < chats.length; i++) {
      var chat = chats[i];
      if (!chat || !chat.id) continue;

      var matched = false;
      var patch = {};

      if (type === 'char') {
        if (chat.presetId === targetId) {
          matched = true;
          patch = {
            id: chat.id,
            presetSnapshot: buildPresetSnapshot(updatedPreset),
            updatedAt: chat.updatedAt
          };
        }
      } else if (type === 'user') {
        if (chat.userPresetId === targetId) {
          matched = true;
          patch = {
            id: chat.id,
            userPresetSnapshot: buildUserPresetSnapshot(updatedPreset),
            updatedAt: chat.updatedAt
          };
        }
      }

      if (matched) {
        try {
          await saveChat(patch);
          result.updated++;
        } catch (saveErr) {
          console.warn('[AiWorkspaceStorage] syncChatsWithUpdatedPreset saveChat failed for chat ' + chat.id + ':', saveErr);
          result.failed++;
        }
      } else {
        result.skipped++;
      }
    }

    return result;
  }

  async function syncDreamStoriesWithUpdatedPreset(updatedPreset, presetType) {
    var result = { updated: 0, skipped: 0, failed: 0 };
    if (!updatedPreset || typeof updatedPreset !== 'object' || !updatedPreset.id) {
      return result;
    }
    var type = String(presetType || '').trim().toLowerCase();
    if (type !== 'char' && type !== 'user') {
      type = (updatedPreset.category === 'user' || updatedPreset.isUser) ? 'user' : 'char';
    }

    var targetId = String(updatedPreset.id).trim();
    if (!targetId) return result;

    var ids = [];
    try {
      ids = await listDreamStoryIds();
    } catch (err) {
      console.warn('[AiWorkspaceStorage] syncDreamStoriesWithUpdatedPreset listDreamStoryIds failed:', err);
      return result;
    }

    for (var i = 0; i < ids.length; i++) {
      var sid = ids[i];
      var story = null;
      try {
        story = await getDreamStory(sid);
      } catch (readErr) {
        console.warn('[AiWorkspaceStorage] syncDreamStoriesWithUpdatedPreset getDreamStory failed for story ' + sid + ':', readErr);
        result.failed++;
        continue;
      }
      if (!story || !story.id) continue;

      var matched = false;
      var nextRecord = null;

      if (type === 'char') {
        var boundCharId = String(story.sourcePresetId || story.presetId || '').trim();
        if (boundCharId && boundCharId === targetId) {
          matched = true;
          var nextCharSnapshot = buildPresetSnapshot(updatedPreset);
          nextRecord = normalizeDreamStoryRecord(Object.assign({}, story, {
            presetSnapshot: nextCharSnapshot,
            preset: nextCharSnapshot,
            updatedAt: story.updatedAt
          }), story.id);
        }
      } else if (type === 'user') {
        var hasUserId = Object.prototype.hasOwnProperty.call(story, 'userPresetId') && story.userPresetId !== undefined;
        var boundUserId = hasUserId ? String(story.userPresetId || '').trim() : '';
        if (boundUserId && boundUserId === targetId) {
          matched = true;
          var nextUserSnapshot = buildUserPresetSnapshot(updatedPreset);
          nextRecord = normalizeDreamStoryRecord(Object.assign({}, story, {
            userPresetSnapshot: nextUserSnapshot,
            updatedAt: story.updatedAt
          }), story.id);
        }
      }

      if (matched && nextRecord) {
        try {
          await dbPutConfig(KEYS.DREAM_STORY_PREFIX + story.id, nextRecord);
          result.updated++;
        } catch (saveErr) {
          console.warn('[AiWorkspaceStorage] syncDreamStoriesWithUpdatedPreset dbPutConfig failed for story ' + story.id + ':', saveErr);
          result.failed++;
        }
      } else {
        result.skipped++;
      }
    }

    return result;
  }


  function generateChatTitle(firstText) {
    var clean = String(firstText || '')
      .replace(/\r?\n+/g, ' ')
      .replace(/^[#>*`\-\s]+/, '')
      .replace(/\s+/g, ' ')
      .trim();
    if (!clean) return '新对话';
    if (clean.length <= 22) return clean;
    return clean.slice(0, 22) + '…';
  }

  function normalizeMessageQuote(rawQuote) {
    if (!rawQuote || typeof rawQuote !== 'object') return null;
    var qContent = String(rawQuote.content == null ? '' : rawQuote.content).trim();
    if (!qContent) return null;
    return {
      id: String(rawQuote.id || '').trim(),
      role: rawQuote.role === 'assistant' ? 'assistant' : 'user',
      content: qContent.slice(0, 600)
    };
  }

  function normalizeMessageTranslations(rawTrans) {
    if (!rawTrans || typeof rawTrans !== 'object' || Array.isArray(rawTrans)) return null;
    var out = {};
    var keys = Object.keys(rawTrans);
    var count = 0;
    for (var i = 0; i < keys.length && count < 12; i++) {
      var k = String(keys[i] || '').trim();
      if (!k || k === '__proto__' || k === 'constructor' || k === 'prototype') continue;
      var item = rawTrans[k];
      if (!item || typeof item !== 'object') continue;
      var text = String(item.text == null ? '' : item.text).trim();
      if (!text) continue;
      out[k] = {
        lang: String(item.lang || k).trim() || k,
        langLabel: String(item.langLabel || k).trim() || k,
        text: text,
        model: item.model ? String(item.model).trim() : '',
        updatedAt: Number(item.updatedAt) || 0
      };
      count++;
    }
    return count > 0 ? out : null;
  }

  function normalizeChatMessage(raw) {
    var src = raw && typeof raw === 'object' ? raw : {};
    var role = src.role === 'assistant' || src.role === 'system' ? src.role : 'user';
    var msg = {
      id: String(src.id || generateMessageId()),
      role: role,
      content: String(src.content == null ? '' : src.content),
      createdAt: Number(src.createdAt) || Date.now(),
      model: src.model ? String(src.model) : '',
      error: src.error ? String(src.error) : '',
      aborted: !!src.aborted,
      deepThink: !!src.deepThink
    };
    var quote = normalizeMessageQuote(src.quote);
    if (quote) msg.quote = quote;
    var editedAt = Number(src.editedAt);
    if (Number.isFinite(editedAt) && editedAt > 0) msg.editedAt = editedAt;
    var translations = normalizeMessageTranslations(src.translations);
    if (translations) msg.translations = translations;
    if (Array.isArray(src.toolCalls) && src.toolCalls.length > 0) {
      msg.toolCalls = src.toolCalls.slice(0, 20).map(function(tc) {
        if (!tc || typeof tc !== 'object') return null;
        return {
          id: String(tc.id || ''),
          name: String(tc.name || ''),
          fullName: String(tc.fullName || ''),
          pluginName: String(tc.pluginName || ''),
          toolLabel: String(tc.toolLabel || ''),
          status: ['running', 'success', 'error'].indexOf(tc.status) !== -1 ? tc.status : 'success',
          summaryText: String(tc.summaryText || ''),
          error: tc.error ? String(tc.error) : '',
          argumentsText: tc.argumentsText ? String(tc.argumentsText) : '',
          resultText: tc.resultText ? String(tc.resultText) : '',
          durationMs: Number(tc.durationMs) || 0
        };
      }).filter(Boolean);
    }
    if (src.retrievalStatus) {
      msg.retrievalStatus = String(src.retrievalStatus).trim().slice(0, 120);
    }
    if (Array.isArray(src.sourceCitations) && src.sourceCitations.length > 0) {
      msg.sourceCitations = src.sourceCitations.slice(0, 12).map(function(ct) {
        if (!ct || typeof ct !== 'object') return null;
        var pNum = Number(ct.pageNumber);
        return {
          scope: ct.scope === 'project' ? 'project' : 'global',
          fileId: String(ct.fileId || '').trim(),
          fileName: String(ct.fileName || '').trim().slice(0, 160),
          pageNumber: (Number.isFinite(pNum) && pNum >= 1) ? Math.floor(pNum) : null,
          chunkIndex: Number.isFinite(Number(ct.chunkIndex)) ? Math.max(0, Math.floor(Number(ct.chunkIndex))) : 0,
          totalChunks: Number.isFinite(Number(ct.totalChunks)) ? Math.max(1, Math.floor(Number(ct.totalChunks))) : 1
        };
      }).filter(function(ct) { return !!(ct && (ct.fileId || ct.fileName)); });
    }
    return msg;
  }

  function normalizeSummarySegment(raw, idx) {
    if (!raw || typeof raw !== 'object') return null;
    var startIdx = Math.max(0, Math.floor(Number(raw.startMessageIndex) || 0));
    var endIdx = Math.max(startIdx, Math.floor(Number(raw.endMessageIndex) || startIdx));
    var status = String(raw.status || 'active').trim().toLowerCase();
    if (['active', 'merged', 'compacted'].indexOf(status) === -1) {
      status = 'active';
    }
    var content = String(raw.content || '').trim().slice(0, 1200);
    if (!content) return null;
    var id = String(raw.id || ('sumseg_' + startIdx + '_' + endIdx + '_' + (idx || 0))).trim();
    var mergedFromIds = Array.isArray(raw.mergedFromIds)
      ? raw.mergedFromIds.filter(Boolean).map(String)
      : [];
    var mergedFromIndices = Array.isArray(raw.mergedFromIndices)
      ? Array.from(new Set(raw.mergedFromIndices.map(function(n) {
          return Math.floor(Number(n) || 0);
        }).filter(function(n) { return n >= 1; }))).sort(function(a, b) { return a - b; })
      : [];
    var segmentNumber = Math.floor(Number(raw.segmentNumber) || 0);
    var mergedSourceCount = Math.floor(Number(raw.mergedSourceCount) || 0);
    var isManualRange = !!(raw.isManualRange || raw.source === 'manual_range' || id.indexOf('manual_range_') === 0);
    var isManualWritten = !isManualRange && !!(raw.isManualWritten || raw.source === 'manual_written' || id.indexOf('manual_') === 0);
    var source = String(raw.source || '').trim();
    if (!source) {
      if (isManualRange) {
        source = 'manual_range';
      } else if (isManualWritten) {
        source = 'manual_written';
      } else if (status === 'merged' || id.indexOf('summerge_') === 0) {
        source = 'merged';
      } else {
        source = 'ai';
      }
    }
    var updatedAt = Number(raw.updatedAt) || 0;
    var normalized = {
      id: id,
      startMessageIndex: startIdx,
      endMessageIndex: endIdx,
      content: content,
      createdAt: Number(raw.createdAt) || 0,
      status: status,
      source: source,
      isManualWritten: isManualWritten,
      mergedFromIds: mergedFromIds
    };
    if (isManualRange) {
      normalized.isManualRange = true;
    }
    if (segmentNumber >= 1) {
      normalized.segmentNumber = segmentNumber;
    }
    if (mergedFromIndices.length > 0) {
      normalized.mergedFromIndices = mergedFromIndices;
    }
    if (mergedSourceCount >= 1) {
      normalized.mergedSourceCount = mergedSourceCount;
    }
    if (updatedAt > 0) {
      normalized.updatedAt = updatedAt;
    }
    return normalized;
  }

  function normalizeChatRecord(raw, forcedId) {
    var now = Date.now();
    var src = raw && typeof raw === 'object' ? raw : {};
    var msgs = Array.isArray(src.messages) ? src.messages.map(normalizeChatMessage) : [];
    var segments = Array.isArray(src.summarySegments)
      ? src.summarySegments.map(normalizeSummarySegment).filter(Boolean)
      : [];
    return {
      id: String(forcedId || src.id || generateChatId()),
      title: String(src.title || '新对话').trim() || '新对话',
      pinned: !!src.pinned,
      messages: msgs,
      createdAt: Number(src.createdAt) || now,
      updatedAt: Number(src.updatedAt) || now,
      model: String(src.model || '').trim(),
      presetId: String(src.presetId || '').trim(),
      presetSnapshot: src.presetSnapshot ? buildPresetSnapshot(src.presetSnapshot) : null,
      userPresetId: String(src.userPresetId || '').trim(),
      userPresetSnapshot: src.userPresetSnapshot ? buildUserPresetSnapshot(src.userPresetSnapshot) : null,
      projectId: String(src.projectId || '').trim(),
      allowGlobalLibrary: src.allowGlobalLibrary !== false,
      branchedFromChatId: String(src.branchedFromChatId || '').trim(),
      branchedFromMessageId: String(src.branchedFromMessageId || '').trim(),
      summary: String(src.summary || '').trim(),
      summaryLegacyBase: String(src.summaryLegacyBase || '').trim(),
      summarySegments: segments,
      summaryUpToCount: Math.max(0, Number(src.summaryUpToCount) || 0),
      summaryUpdatedAt: Number(src.summaryUpdatedAt) || 0,
      lastMemoryMessageId: String(src.lastMemoryMessageId || '').trim()
    };
  }

  async function listChats() {
    var ids = await dbGetConfig(KEYS.CHAT_IDS);
    if (!Array.isArray(ids)) ids = [];
    var items = [];
    for (var i = 0; i < ids.length; i++) {
      var id = ids[i];
      var raw = await dbGetConfig(KEYS.CHAT_PREFIX + id);
      if (raw && typeof raw === 'object') {
        items.push(normalizeChatRecord(raw, id));
      }
    }
    items.sort(function(a, b) {
      if (!!a.pinned !== !!b.pinned) return a.pinned ? -1 : 1;
      return (b.updatedAt || 0) - (a.updatedAt || 0);
    });
    return items;
  }

  async function getChat(id) {
    if (!id) return null;
    var raw = await dbGetConfig(KEYS.CHAT_PREFIX + id);
    if (!raw || typeof raw !== 'object') return null;
    return normalizeChatRecord(raw, id);
  }

  async function createChat(data) {
    var ids = await dbGetConfig(KEYS.CHAT_IDS);
    if (!Array.isArray(ids)) ids = [];
    var now = Date.now();
    var src = data && typeof data === 'object' ? data : {};
    var chat = normalizeChatRecord(Object.assign({}, src, {
      id: src.id || generateChatId(),
      createdAt: now,
      updatedAt: now
    }));
    await dbPutConfig(KEYS.CHAT_PREFIX + chat.id, chat);
    if (ids.indexOf(chat.id) === -1) {
      ids.unshift(chat.id);
      await dbPutConfig(KEYS.CHAT_IDS, ids);
    }
    return chat;
  }

  async function saveChat(chatData) {
    if (!chatData || !chatData.id) {
      return await createChat(chatData || {});
    }
    var existing = await getChat(chatData.id);
    if (!existing) {
      return await createChat(chatData);
    }
    var updated = normalizeChatRecord(Object.assign({}, existing, chatData, {
      id: existing.id,
      createdAt: existing.createdAt,
      updatedAt: Number(chatData.updatedAt) || Date.now()
    }), existing.id);
    await dbPutConfig(KEYS.CHAT_PREFIX + updated.id, updated);
    return updated;
  }

  async function renameChat(id, title) {
    var cleanTitle = String(title || '').trim();
    if (!id || !cleanTitle) return null;
    var chat = await getChat(id);
    if (!chat) return null;
    chat.title = cleanTitle.slice(0, 80);
    chat.updatedAt = Date.now();
    return await saveChat(chat);
  }

  async function togglePinChat(id) {
    if (!id) return null;
    var chat = await getChat(id);
    if (!chat) return null;
    chat.pinned = !chat.pinned;
    chat.updatedAt = Date.now();
    return await saveChat(chat);
  }

  async function deleteChat(id) {
    try { await unlinkChatFromGlobalDocs(id); } catch (_) {}
    if (!id) return false;
    var ids = await dbGetConfig(KEYS.CHAT_IDS);
    if (!Array.isArray(ids)) ids = [];
    var idx = ids.indexOf(id);
    if (idx !== -1) {
      ids.splice(idx, 1);
      await dbPutConfig(KEYS.CHAT_IDS, ids);
    }
    await dbDeleteConfig(KEYS.CHAT_PREFIX + id);
    return true;
  }

  async function searchChats(query) {
    var list = await listChats();
    var q = String(query || '').trim().toLowerCase();
    if (!q) return list;
    return list.filter(function(chat) {
      if ((chat.title || '').toLowerCase().indexOf(q) !== -1) return true;
      return (chat.messages || []).some(function(m) {
        return String(m.content || '').toLowerCase().indexOf(q) !== -1;
      });
    });
  }

  // ===== 9.5 独立消息收藏存储（aiw_favorites，持久化并纳入知屿完整备份） =====
  function generateFavoriteId() {
    return 'fav_' + Date.now() + '_' + Math.random().toString(36).slice(2, 7);
  }

  function normalizeFavoriteRecord(raw) {
    var src = raw && typeof raw === 'object' ? raw : {};
    var role = src.role === 'user' ? 'user' : 'assistant';
    return {
      id: String(src.id || generateFavoriteId()).trim(),
      chatId: String(src.chatId || '').trim(),
      chatTitle: String(src.chatTitle || '未命名对话').trim() || '未命名对话',
      messageId: String(src.messageId || '').trim(),
      role: role,
      content: String(src.content == null ? '' : src.content),
      model: String(src.model || '').trim(),
      messageCreatedAt: Number(src.messageCreatedAt) || 0,
      createdAt: Number(src.createdAt) || Date.now()
    };
  }

  function buildFavoriteLookupKey(chatId, messageId, role, content) {
    var cid = String(chatId || '').trim();
    var mid = String(messageId || '').trim();
    if (cid && mid) return 'cm:' + cid + '::' + mid;
    if (mid) return 'm:' + mid;
    return 'rc:' + (role === 'user' ? 'user' : 'assistant') + '::' + String(content || '').trim();
  }

  async function listFavorites() {
    var raw = await dbGetConfig(KEYS.FAVORITES);
    if (!Array.isArray(raw)) return [];
    var seen = {};
    var items = [];
    for (var i = 0; i < raw.length; i++) {
      if (!raw[i] || typeof raw[i] !== 'object') continue;
      var norm = normalizeFavoriteRecord(raw[i]);
      if (!norm.content.trim()) continue;
      var k = buildFavoriteLookupKey(norm.chatId, norm.messageId, norm.role, norm.content);
      if (seen[k]) continue;
      seen[k] = true;
      items.push(norm);
    }
    items.sort(function(a, b) {
      return (b.createdAt || 0) - (a.createdAt || 0);
    });
    return items;
  }

  async function saveFavoritesList(list) {
    var arr = Array.isArray(list) ? list : [];
    await dbPutConfig(KEYS.FAVORITES, arr);
    return arr;
  }

  async function isMessageFavorited(chatId, messageId) {
    var cid = String(chatId || '').trim();
    var mid = String(messageId || '').trim();
    if (!mid) return false;
    var list = await listFavorites();
    return list.some(function(item) {
      if (cid && item.chatId) {
        return item.chatId === cid && item.messageId === mid;
      }
      return item.messageId === mid;
    });
  }

  async function addFavorite(data) {
    var norm = normalizeFavoriteRecord(data);
    if (!norm.content.trim()) return { added: false, item: null, favorites: await listFavorites() };
    var list = await listFavorites();
    var targetKey = buildFavoriteLookupKey(norm.chatId, norm.messageId, norm.role, norm.content);
    var existing = list.find(function(it) {
      return buildFavoriteLookupKey(it.chatId, it.messageId, it.role, it.content) === targetKey;
    });
    if (existing) {
      return { added: false, item: existing, favorites: list };
    }
    list.unshift(norm);
    await saveFavoritesList(list);
    return { added: true, item: norm, favorites: list };
  }

  async function removeFavoriteById(favId) {
    var cleanId = String(favId || '').trim();
    if (!cleanId) return { removed: false, favorites: await listFavorites() };
    var list = await listFavorites();
    var next = list.filter(function(it) { return it.id !== cleanId; });
    if (next.length !== list.length) {
      await saveFavoritesList(next);
      return { removed: true, favorites: next };
    }
    return { removed: false, favorites: list };
  }

  async function removeFavoriteByMessage(chatId, messageId) {
    var cid = String(chatId || '').trim();
    var mid = String(messageId || '').trim();
    if (!mid) return { removed: false, favorites: await listFavorites() };
    var list = await listFavorites();
    var next = list.filter(function(it) {
      if (cid && it.chatId) {
        return !(it.chatId === cid && it.messageId === mid);
      }
      return it.messageId !== mid;
    });
    if (next.length !== list.length) {
      await saveFavoritesList(next);
      return { removed: true, favorites: next };
    }
    return { removed: false, favorites: list };
  }

  async function toggleMessageFavorite(data) {
    var norm = normalizeFavoriteRecord(data);
    var list = await listFavorites();
    var targetKey = buildFavoriteLookupKey(norm.chatId, norm.messageId, norm.role, norm.content);
    var idx = list.findIndex(function(it) {
      if (norm.messageId && it.messageId === norm.messageId && (!norm.chatId || !it.chatId || it.chatId === norm.chatId)) {
        return true;
      }
      return buildFavoriteLookupKey(it.chatId, it.messageId, it.role, it.content) === targetKey;
    });
    if (idx !== -1) {
      list.splice(idx, 1);
      await saveFavoritesList(list);
      return { favorited: false, item: null, favorites: list };
    }
    if (!norm.content.trim()) {
      return { favorited: false, item: null, favorites: list };
    }
    list.unshift(norm);
    await saveFavoritesList(list);
    return { favorited: true, item: norm, favorites: list };
  }

  async function searchFavorites(query) {
    var list = await listFavorites();
    var q = String(query || '').trim().toLowerCase();
    if (!q) return list;
    return list.filter(function(item) {
      return (item.content || '').toLowerCase().indexOf(q) !== -1 ||
        (item.chatTitle || '').toLowerCase().indexOf(q) !== -1 ||
        (item.model || '').toLowerCase().indexOf(q) !== -1;
    });
  }

  async function syncFavoriteMessageContent(chatId, messageId, nextContent, nextChatTitle) {
    var mid = String(messageId || '').trim();
    if (!mid) return false;
    var cid = String(chatId || '').trim();
    var list = await listFavorites();
    var changed = false;
    for (var i = 0; i < list.length; i++) {
      var it = list[i];
      if (it.messageId === mid && (!cid || !it.chatId || it.chatId === cid)) {
        if (nextContent !== undefined && nextContent !== null) {
          it.content = String(nextContent);
        }
        if (nextChatTitle) {
          it.chatTitle = String(nextChatTitle);
        }
        changed = true;
      }
    }
    if (changed) await saveFavoritesList(list);
    return changed;
  }

  // ===== 10. 独立长期记忆存储（aiw_memory_ids / aiw_memory:<id>，绝不混入 db.memories） =====
  function generateMemoryId() {
    return 'mem_' + Date.now() + '_' + Math.random().toString(36).slice(2, 7);
  }

  function normalizeMemoryCategory(cat) {
    var val = String(cat || '').trim();
    if (MEMORY_CATEGORIES.indexOf(val) !== -1) return val;
    if (/偏好|喜好|口味|风格/.test(val)) return '偏好';
    if (/习惯|作息|日常/.test(val)) return '习惯';
    if (/计划|目标|规划/.test(val)) return '长期计划';
    if (/项目|工作|开发|任务/.test(val)) return '项目';
    if (/决定|选择|约定/.test(val)) return '决定';
    if (/身份|职业|背景|个人/.test(val)) return '身份信息';
    return '备忘';
  }

  function normalizeMemoryScope(scope) {
    var val = String(scope || '').trim().toLowerCase();
    return MEMORY_SCOPES.indexOf(val) !== -1 ? val : 'user';
  }

  function normalizeImportance(val) {
    var n = Math.round(Number(val));
    if (!Number.isFinite(n)) return 3;
    return Math.max(1, Math.min(5, n));
  }

  function normalizeTemporalState(val, statusHint) {
    var v = String(val || '').trim().toLowerCase();
    if (['current', 'past', 'future_plan', 'completed', 'cancelled', 'paused'].indexOf(v) !== -1) return v;
    var st = String(statusHint || '').trim().toLowerCase();
    if (st === 'paused') return 'paused';
    if (st === 'historical') return 'past';
    if (st === 'completed') return 'completed';
    if (st === 'cancelled') return 'cancelled';
    return 'current';
  }

  function normalizeMemoryStatus(val, temporalState) {
    var v = String(val || '').trim().toLowerCase();
    if (['active', 'historical', 'completed', 'cancelled', 'paused'].indexOf(v) !== -1) return v;
    if (temporalState === 'paused') return 'paused';
    if (temporalState === 'past') return 'historical';
    if (temporalState === 'completed') return 'completed';
    if (temporalState === 'cancelled') return 'cancelled';
    return 'active';
  }

  function normalizeConfidenceValue(val) {
    if (val === undefined || val === null || val === '') return 0.85;
    var n = Number(val);
    if (!Number.isFinite(n)) return 0.85;
    if (n > 1 && n <= 100) n = n / 100;
    return Math.round(Math.max(0, Math.min(1, n)) * 100) / 100;
  }

  function normalizeConflictState(val) {
    var v = String(val || '').trim().toLowerCase();
    if (['none', 'superseded', 'pending_confirmation', 'temporary_override'].indexOf(v) !== -1) return v;
    return 'none';
  }

  function normalizeMemoryRelations(rawRelations, selfId) {
    if (!Array.isArray(rawRelations)) return [];
    var out = [];
    var seen = {};
    for (var i = 0; i < rawRelations.length && out.length < 16; i++) {
      var r = rawRelations[i];
      if (!r || typeof r !== 'object') continue;
      var targetId = String(r.targetId || '').trim();
      if (!targetId || (selfId && targetId === selfId)) continue;
      var type = String(r.type || 'related_entity').trim() || 'related_entity';
      var key = targetId + ':' + type;
      if (seen[key]) continue;
      seen[key] = true;
      out.push({
        targetId: targetId,
        tags: normalizeGlobalDocTags(src.tags),
      type: type,
        label: String(r.label || '').trim().slice(0, 32),
        reason: String(r.reason || '').trim().slice(0, 100),
        updatedAt: Number(r.updatedAt) || Date.now()
      });
    }
    return out;
  }

  function normalizeMergeRecords(rawRecords) {
    if (!Array.isArray(rawRecords)) return [];
    var out = [];
    for (var i = 0; i < rawRecords.length && out.length < 8; i++) {
      var rec = rawRecords[i];
      if (!rec || typeof rec !== 'object') continue;
      var mc = String(rec.mergedContent || '').trim();
      var re = String(rec.rawExpression || '').trim();
      if (!mc && !re) continue;
      out.push({
        mergedAt: Number(rec.mergedAt) || Date.now(),
        mergedContent: mc.slice(0, 260),
        rawExpression: re.slice(0, 260),
        sourceChatId: String(rec.sourceChatId || '').trim(),
        sourceChatTitle: String(rec.sourceChatTitle || '').trim().slice(0, 80),
        reason: String(rec.reason || '').trim().slice(0, 100)
      });
    }
    return out;
  }

  function normalizeSourceChats(rawList, fallbackChatId, fallbackChatTitle, fallbackTime) {
    var out = [];
    var seen = {};
    function pushItem(chatId, chatTitle, mentionedAt) {
      var cid = String(chatId || '').trim();
      var title = String(chatTitle || '').trim().slice(0, 80);
      if (!cid && !title) return;
      var key = cid || ('title:' + title);
      if (seen[key]) return;
      seen[key] = true;
      out.push({
        chatId: cid,
        chatTitle: title,
        mentionedAt: Number(mentionedAt) || Date.now()
      });
    }
    if (Array.isArray(rawList)) {
      for (var i = 0; i < rawList.length && out.length < 8; i++) {
        var it = rawList[i];
        if (it && typeof it === 'object') {
          pushItem(it.chatId, it.chatTitle, it.mentionedAt);
        }
      }
    }
    if (!out.length && (fallbackChatId || fallbackChatTitle)) {
      pushItem(fallbackChatId, fallbackChatTitle, fallbackTime);
    }
    return out;
  }

  function normalizeEntityList(rawEntities) {
    if (!Array.isArray(rawEntities)) return [];
    var out = [];
    var seen = {};
    for (var i = 0; i < rawEntities.length && out.length < 12; i++) {
      var e = String(rawEntities[i] || '').trim().toLowerCase();
      if (!e || e.length < 2 || seen[e]) continue;
      seen[e] = true;
      out.push(e.slice(0, 40));
    }
    return out;
  }

  function computeDefaultDynamicScore(importance, status, archived) {
    var base = Math.max(1, Math.min(5, Number(importance) || 3)) * 18;
    if (status === 'cancelled') base -= 24;
    else if (status === 'completed') base -= 16;
    else if (status === 'historical') base -= 14;
    else if (status === 'paused') base -= 8;
    if (archived) base -= 10;
    return Math.max(5, Math.min(100, Math.round(base)));
  }

  function normalizeMemoryRecord(raw, forcedId) {
    var now = Date.now();
    var src = raw && typeof raw === 'object' ? raw : {};
    var id = String(forcedId || src.id || generateMemoryId());
    var temporalState = normalizeTemporalState(src.temporalState, src.status);
    var status = normalizeMemoryStatus(src.status, temporalState);
    var createdAt = Number(src.createdAt) || now;
    var mentionedAt = Number(src.mentionedAt) || createdAt;
    var importance = normalizeImportance(src.importance);
    var archived = src.archived === true;
    var historyList = Array.isArray(src.history) ? src.history.slice(0, 6).map(function(h) {
      if (!h || typeof h !== 'object') return null;
      var hc = String(h.content || '').trim();
      if (!hc) return null;
      return {
        content: hc.slice(0, 260),
        updatedAt: Number(h.updatedAt) || now,
        temporalState: normalizeTemporalState(h.temporalState, h.status),
        status: normalizeMemoryStatus(h.status, h.temporalState),
        reason: String(h.reason || '').trim().slice(0, 100)
      };
    }).filter(Boolean) : [];

    var conflictWithIds = Array.isArray(src.conflictWithIds)
      ? src.conflictWithIds.filter(function(cid) { return cid && String(cid) !== id; }).map(String).filter(function(v, idx, arr) { return arr.indexOf(v) === idx; }).slice(0, 8)
      : [];

    var rawDynScore = Number(src.dynamicScore);
    var dynamicScore = Number.isFinite(rawDynScore) && rawDynScore > 0
      ? Math.max(5, Math.min(100, Math.round(rawDynScore)))
      : computeDefaultDynamicScore(importance, status, archived);

    var sourceChatId = String(src.sourceChatId || '').trim();
    var sourceChatTitle = String(src.sourceChatTitle || '').trim();

    return {
      id: id,
      content: String(src.content || '').trim(),
      category: normalizeMemoryCategory(src.category),
      createdAt: createdAt,
      updatedAt: Number(src.updatedAt) || now,
      mentionedAt: mentionedAt,
      rawExpression: String(src.rawExpression || '').trim().slice(0, 260),
      sourceChatId: sourceChatId,
      sourceChatTitle: sourceChatTitle,
      sourceChats: normalizeSourceChats(src.sourceChats, sourceChatId, sourceChatTitle, mentionedAt),
      importance: importance,
      manualImportance: src.manualImportance === true,
      dynamicScore: dynamicScore,
      scope: normalizeMemoryScope(src.scope),
      userId: String(src.userId || 'local_user').trim() || 'local_user',
      projectId: String(src.projectId || '').trim(),
      allowGlobalLibrary: src.allowGlobalLibrary !== false,
      confidence: normalizeConfidenceValue(src.confidence),
      temporalState: temporalState,
      status: status,
      archived: archived,
      archivedAt: archived ? (Number(src.archivedAt) || Number(src.updatedAt) || now) : 0,
      archiveReason: archived ? String(src.archiveReason || '').trim().slice(0, 140) : '',
      manualRestoredAt: archived ? 0 : (Number.isFinite(Number(src.manualRestoredAt)) ? Math.max(0, Math.floor(Number(src.manualRestoredAt))) : 0),
      scenario: String(src.scenario || '').trim().slice(0, 60),
      scenarioLabel: String(src.scenarioLabel || '').trim().slice(0, 40),
      conflictState: normalizeConflictState(src.conflictState),
      conflictWithIds: conflictWithIds,
      factType: String(src.factType || 'direct_fact').trim() || 'direct_fact',
      factSource: String(src.factSource || 'user_statement').trim() || 'user_statement',
      userConfirmed: src.userConfirmed === true,
      semanticKey: String(src.semanticKey || '').trim().slice(0, 120),
      relation: String(src.relation || 'new').trim() || 'new',
      supersedesId: String(src.supersedesId || '').trim(),
      supersededById: String(src.supersededById || '').trim(),
      previousContent: String(src.previousContent || '').trim().slice(0, 260),
      mentionCount: Math.max(1, Math.round(Number(src.mentionCount) || 1)),
      independentMentionCount: (Number.isFinite(Number(src.independentMentionCount)) && Number(src.independentMentionCount) >= 1)
        ? Math.max(1, Math.round(Number(src.independentMentionCount)))
        : 1,
      usageCount: Math.max(0, Math.round(Number(src.usageCount) || 0)),
      lastUsedAt: Math.max(0, Number(src.lastUsedAt) || 0),
      entities: normalizeEntityList(src.entities),
      relations: normalizeMemoryRelations(src.relations, id),
      mergeRecords: normalizeMergeRecords(src.mergeRecords),
      history: historyList
    };
  }

  function clampMemoryNumericSetting(key, rawVal, fallbackVal) {
    var spec = MEMORY_SETTING_BOUNDS[key];
    if (!spec) return Number(rawVal) || 0;
    var resolvedFallback = (typeof fallbackVal === 'number' && Number.isFinite(fallbackVal))
      ? Math.min(spec.max, Math.max(spec.min, Math.round(fallbackVal)))
      : spec.def;
    if (rawVal === undefined || rawVal === null || rawVal === '') {
      return resolvedFallback;
    }
    var n = Math.round(Number(rawVal));
    if (!Number.isFinite(n)) {
      return resolvedFallback;
    }
    if (n < spec.min) return spec.min;
    if (n > spec.max) return spec.max;
    return n;
  }

  function sanitizeMemorySettings(raw, base, options) {
    var src = raw && typeof raw === 'object' ? raw : {};
    var prev = base && typeof base === 'object' ? base : DEFAULT_MEMORY_SETTINGS;
    var strategy = src.strategy != null ? String(src.strategy) : String(prev.strategy || 'natural');
    if (!MEMORY_STRATEGY_PRESETS[strategy]) strategy = 'natural';
    var allowIndependent = !!(options && options.summaryApiComplete === true);
    var rawSummaryModelMode = src.summaryModelMode != null ? String(src.summaryModelMode).trim() : String(prev.summaryModelMode || 'follow_chat');
    var summaryModelMode = (rawSummaryModelMode === 'independent' && allowIndependent)
      ? 'independent'
      : 'follow_chat';

    var rawCustomSummaryPrompt = src.customSummaryPrompt != null
      ? String(src.customSummaryPrompt)
      : String(prev.customSummaryPrompt || '');
    var customSummaryPrompt = rawCustomSummaryPrompt
      .replace(/\r\n/g, '\n')
      .trim()
      .slice(0, MAX_CUSTOM_SUMMARY_PROMPT_LENGTH);

    return {
      shortTermContext: typeof src.shortTermContext === 'boolean' ? src.shortTermContext : (prev.shortTermContext !== false),
      autoSummary: typeof src.autoSummary === 'boolean' ? src.autoSummary : (prev.autoSummary !== false),
      summaryModelMode: summaryModelMode,
      customSummaryPrompt: customSummaryPrompt,
      summaryReadWorldBook: false,
      crossChatMemory: typeof src.crossChatMemory === 'boolean' ? src.crossChatMemory : (prev.crossChatMemory !== false),
      useMemory: typeof src.useMemory === 'boolean' ? src.useMemory : (prev.useMemory !== false),
      autoMemory: typeof src.autoMemory === 'boolean' ? src.autoMemory : (prev.autoMemory !== false),
      referenceHistoryChats: typeof src.referenceHistoryChats === 'boolean' ? src.referenceHistoryChats : (prev.referenceHistoryChats !== false),
      strategy: strategy,
      summaryTriggerChars: clampMemoryNumericSetting('summaryTriggerChars', src.summaryTriggerChars, prev.summaryTriggerChars),
      recentRawMessagesLimit: clampMemoryNumericSetting('recentRawMessagesLimit', src.recentRawMessagesLimit, prev.recentRawMessagesLimit),
      summaryIntervalMessages: clampMemoryNumericSetting('summaryIntervalMessages', src.summaryIntervalMessages, prev.summaryIntervalMessages),
      summaryMergeThreshold: clampMemoryNumericSetting('summaryMergeThreshold', src.summaryMergeThreshold, prev.summaryMergeThreshold),
      maxMemoryRecallCount: clampMemoryNumericSetting('maxMemoryRecallCount', src.maxMemoryRecallCount, prev.maxMemoryRecallCount),
      maxSingleMemoryLength: clampMemoryNumericSetting('maxSingleMemoryLength', src.maxSingleMemoryLength, prev.maxSingleMemoryLength),
      updatedAt: Number(src.updatedAt) || Number(prev.updatedAt) || 0
    };
  }

  function resolveMemorySettingsStorageKey(projectId) {
    var pid = String(projectId || '').trim();
    return pid ? (KEYS.PROJECT_MEMORY_SETTINGS_PREFIX + pid) : KEYS.MEMORY_SETTINGS;
  }

  async function getMemorySettings(projectId) {
    var key = resolveMemorySettingsStorageKey(projectId);
    var saved = await dbGetConfig(key);
    var summaryApi = await getSummaryApiConfig();
    return sanitizeMemorySettings(saved, DEFAULT_MEMORY_SETTINGS, {
      summaryApiComplete: !!(summaryApi && summaryApi.complete)
    });
  }

  async function saveMemorySettings(patch, projectId) {
    var pid = String(projectId || '').trim();
    var key = resolveMemorySettingsStorageKey(pid);
    var current = await getMemorySettings(pid);
    var summaryApi = await getSummaryApiConfig();
    var p = patch && typeof patch === 'object' ? patch : {};
    var nextInput = Object.assign({}, current, p, { updatedAt: Date.now() });
    if (p.strategy && MEMORY_STRATEGY_PRESETS[p.strategy] && p.applyStrategyPreset !== false) {
      var preset = MEMORY_STRATEGY_PRESETS[p.strategy];
      if (p.summaryTriggerChars === undefined) nextInput.summaryTriggerChars = preset.summaryTriggerChars;
      if (p.recentRawMessagesLimit === undefined) nextInput.recentRawMessagesLimit = preset.recentRawMessagesLimit;
      if (p.maxMemoryRecallCount === undefined) nextInput.maxMemoryRecallCount = preset.maxMemoryRecallCount;
      if (p.maxSingleMemoryLength === undefined) nextInput.maxSingleMemoryLength = preset.maxSingleMemoryLength;
    }
    var next = sanitizeMemorySettings(nextInput, current, {
      summaryApiComplete: !!(summaryApi && summaryApi.complete)
    });
    next.updatedAt = Date.now();
    return await dbPutConfig(key, next);
  }

  async function applyMemoryStrategy(strategyId, projectId) {
    var preset = MEMORY_STRATEGY_PRESETS[strategyId] || MEMORY_STRATEGY_PRESETS.natural;
    return await saveMemorySettings({
      strategy: preset.id,
      summaryTriggerChars: preset.summaryTriggerChars,
      recentRawMessagesLimit: preset.recentRawMessagesLimit,
      maxMemoryRecallCount: preset.maxMemoryRecallCount,
      maxSingleMemoryLength: preset.maxSingleMemoryLength
    }, projectId);
  }

  async function resetMemorySettingsToDefaults(projectId) {
    var key = resolveMemorySettingsStorageKey(projectId);
    var next = Object.assign({}, DEFAULT_MEMORY_SETTINGS, { updatedAt: Date.now() });
    return await dbPutConfig(key, next);
  }

  async function listMemories(options) {
    var opts = options && typeof options === 'object' ? options : {};
    var ids = await dbGetConfig(KEYS.MEMORY_IDS);
    if (!Array.isArray(ids)) ids = [];
    var items = [];
    for (var i = 0; i < ids.length; i++) {
      var id = ids[i];
      var raw = await dbGetConfig(KEYS.MEMORY_PREFIX + id);
      if (raw && typeof raw === 'object') {
        var norm = normalizeMemoryRecord(raw, id);
        if (norm.content) {
          if (opts.userId && norm.userId !== opts.userId) continue;
          if (opts.scope && norm.scope !== opts.scope) continue;
          if (Object.prototype.hasOwnProperty.call(opts, 'projectId')) {
            var targetPid = String(opts.projectId || '').trim();
            var normPid = String(norm.projectId || '').trim();
            if (targetPid) {
              if (normPid !== targetPid || norm.scope !== 'project') continue;
            } else {
              if (normPid || norm.scope === 'project') continue;
            }
          }
          items.push(norm);
        }
      }
    }
    items.sort(function(a, b) {
      return (b.updatedAt || b.createdAt || 0) - (a.updatedAt || a.createdAt || 0);
    });
    return items;
  }

  async function getMemory(id) {
    if (!id) return null;
    var raw = await dbGetConfig(KEYS.MEMORY_PREFIX + id);
    if (!raw || typeof raw !== 'object') return null;
    return normalizeMemoryRecord(raw, id);
  }

  async function createMemory(data) {
    var ids = await dbGetConfig(KEYS.MEMORY_IDS);
    if (!Array.isArray(ids)) ids = [];
    var now = Date.now();
    var src = data && typeof data === 'object' ? data : {};
    var mem = normalizeMemoryRecord(Object.assign({}, src, {
      id: src.id || generateMemoryId(),
      createdAt: Number(src.createdAt) || now,
      updatedAt: Number(src.updatedAt) || now
    }));
    if (!mem.content) return null;

    await dbPutConfig(KEYS.MEMORY_PREFIX + mem.id, mem);
    if (ids.indexOf(mem.id) === -1) {
      ids.unshift(mem.id);
      await dbPutConfig(KEYS.MEMORY_IDS, ids);
    }
    return mem;
  }

  async function updateMemory(id, patch, options) {
    if (!id) return null;
    var existing = await getMemory(id);
    if (!existing) return null;
    var p = patch && typeof patch === 'object' ? patch : {};
    var opts = options && typeof options === 'object' ? options : {};
    var nextHistory = Array.isArray(p.history) ? p.history.slice(0, 6) : (Array.isArray(existing.history) ? existing.history.slice(0, 6) : []);
    var prevContent = existing.previousContent || '';
    if (p.content && String(p.content).trim() !== existing.content && !opts.skipHistoryPush) {
      prevContent = existing.content;
      nextHistory.unshift({
        content: existing.content,
        updatedAt: existing.updatedAt || existing.createdAt,
        temporalState: existing.temporalState || 'current',
        status: existing.status || 'active',
        reason: String(opts.historyReason || p.historyReason || '').trim().slice(0, 100)
      });
      nextHistory = nextHistory.slice(0, 6);
    }
    var next = normalizeMemoryRecord(Object.assign({}, existing, p, {
      id: existing.id,
      createdAt: existing.createdAt,
      updatedAt: opts.preserveUpdatedAt ? (existing.updatedAt || existing.createdAt) : Date.now(),
      previousContent: p.previousContent != null ? p.previousContent : prevContent,
      history: nextHistory
    }), existing.id);
    if (!next.content) return null;
    await dbPutConfig(KEYS.MEMORY_PREFIX + existing.id, next);
    return next;
  }

  function normalizeDeletedSignatureText(text) {
    return String(text || '')
      .toLowerCase()
      .replace(/^[-*•\d.)\s]+/, '')
      .replace(/[\s，。！？、；：“”"'‘’（）()【】\[\],.!?;:~`「」]+/g, '')
      .trim();
  }

  async function listDeletedMemorySignatures() {
    var list = await dbGetConfig(KEYS.DELETED_MEMORY_SIGS);
    return Array.isArray(list) ? list : [];
  }

  async function addDeletedMemorySignature(mem) {
    if (!mem || !mem.content) return [];
    var norm = normalizeDeletedSignatureText(mem.content);
    if (!norm) return await listDeletedMemorySignatures();
    var list = await listDeletedMemorySignatures();
    var filtered = list.filter(function(item) { return item && item.norm !== norm; });
    filtered.unshift({
      norm: norm,
      content: String(mem.content || '').slice(0, 120),
      sourceChatId: String(mem.sourceChatId || ''),
      deletedAt: Date.now()
    });
    if (filtered.length > 100) filtered = filtered.slice(0, 100);
    return await dbPutConfig(KEYS.DELETED_MEMORY_SIGS, filtered);
  }

  async function removeDeletedMemorySignatureByContent(content) {
    var norm = normalizeDeletedSignatureText(content);
    if (!norm) return;
    var list = await listDeletedMemorySignatures();
    var next = list.filter(function(item) { return item && item.norm !== norm; });
    if (next.length !== list.length) {
      await dbPutConfig(KEYS.DELETED_MEMORY_SIGS, next);
    }
  }

  async function cleanupDanglingMemoryReferences(deletedId) {
    if (!deletedId) return 0;
    var all = await listMemories();
    var touched = 0;
    for (var i = 0; i < all.length; i++) {
      var mem = all[i];
      if (!mem || mem.id === deletedId) continue;
      var changed = false;
      var nextRelations = (Array.isArray(mem.relations) ? mem.relations : []).filter(function(r) {
        if (r && r.targetId === deletedId) {
          changed = true;
          return false;
        }
        return true;
      });
      var nextConflicts = (Array.isArray(mem.conflictWithIds) ? mem.conflictWithIds : []).filter(function(cid) {
        if (cid === deletedId) {
          changed = true;
          return false;
        }
        return true;
      });
      var nextSupersedesId = mem.supersedesId === deletedId ? '' : mem.supersedesId;
      var nextSupersededById = mem.supersededById === deletedId ? '' : mem.supersededById;
      if (nextSupersedesId !== mem.supersedesId || nextSupersededById !== mem.supersededById) {
        changed = true;
      }
      var nextConflictState = mem.conflictState;
      if (nextConflictState === 'pending_confirmation' && nextConflicts.length === 0) {
        nextConflictState = 'none';
        changed = true;
      }
      if (changed) {
        await updateMemory(mem.id, {
          relations: nextRelations,
          conflictWithIds: nextConflicts,
          conflictState: nextConflictState,
          supersedesId: nextSupersedesId,
          supersededById: nextSupersededById
        }, { preserveUpdatedAt: true, skipHistoryPush: true });
        touched++;
      }
    }
    return touched;
  }

  async function deleteMemory(id) {
    if (!id) return false;
    var existing = await getMemory(id);
    if (existing) {
      await addDeletedMemorySignature(existing);
    }
    var ids = await dbGetConfig(KEYS.MEMORY_IDS);
    if (!Array.isArray(ids)) ids = [];
    var idx = ids.indexOf(id);
    if (idx !== -1) {
      ids.splice(idx, 1);
      await dbPutConfig(KEYS.MEMORY_IDS, ids);
    }
    await dbDeleteConfig(KEYS.MEMORY_PREFIX + id);
    try {
      if (global.AiWorkspaceMemoryManager && typeof global.AiWorkspaceMemoryManager.cleanupRelationsAfterDelete === 'function') {
        await global.AiWorkspaceMemoryManager.cleanupRelationsAfterDelete(id, existing ? existing.userId : 'local_user');
      } else {
        await cleanupDanglingMemoryReferences(id);
      }
    } catch (_) {
      try { await cleanupDanglingMemoryReferences(id); } catch (_2) {}
    }
    return true;
  }

  async function clearAllMemories(options) {
    var opts = options && typeof options === 'object' ? options : null;
    if (opts && Object.prototype.hasOwnProperty.call(opts, 'projectId')) {
      var scopedList = await listMemories({ projectId: String(opts.projectId || '').trim() });
      for (var s = 0; s < scopedList.length; s++) {
        await deleteMemory(scopedList[s].id);
      }
      return true;
    }
    var existingList = await listMemories();
    for (var k = 0; k < existingList.length; k++) {
      await addDeletedMemorySignature(existingList[k]);
    }
    var ids = await dbGetConfig(KEYS.MEMORY_IDS);
    if (!Array.isArray(ids)) ids = [];
    for (var i = 0; i < ids.length; i++) {
      await dbDeleteConfig(KEYS.MEMORY_PREFIX + ids[i]);
    }
    await dbPutConfig(KEYS.MEMORY_IDS, []);
    return true;
  }

  // ===== 11. 持久化记忆与摘要任务队列（防止切换聊天/刷新丢失，支持失败记录与重试） =====
  function generateTaskId() {
    return 'memtask_' + Date.now() + '_' + Math.random().toString(36).slice(2, 7);
  }

  function sanitizeTaskErrorText(rawErr) {
    var s = String(rawErr || '').trim();
    if (!s) return '';
    return s
      .replace(/\bsk-(?:proj-|live-|test-)?[A-Za-z0-9_-]{8,}\b/gi, 'sk-***')
      .replace(/\bBearer\s+[A-Za-z0-9._-]{8,}\b/gi, 'Bearer ***')
      .replace(/\bAIza[0-9A-Za-z_-]{10,}\b/g, 'AIza***')
      .slice(0, 220);
  }

  function normalizeMemoryTaskRecord(raw) {
    var src = raw && typeof raw === 'object' ? raw : {};
    var status = String(src.status || 'pending');
    if (status === 'done') {
      status = src.memoryWritten ? 'saved' : 'skipped';
    }
    if (['pending', 'running', 'saved', 'skipped', 'failed', 'retry_waiting'].indexOf(status) === -1) {
      status = 'pending';
    }
    var savedIds = Array.isArray(src.savedMemoryIds) ? src.savedMemoryIds.filter(Boolean).map(String) : [];
    return {
      id: String(src.id || generateTaskId()),
      type: String(src.type || 'extract_memory'),
      turnKey: String(src.turnKey || '').trim(),
      chatId: String(src.chatId || ''),
      chatTitle: String(src.chatTitle || ''),
      projectId: String(src.projectId || ''),
      userId: String(src.userId || 'local_user'),
      payload: src.payload && typeof src.payload === 'object' ? deepClone(src.payload) : {},
      status: status,
      attempts: Math.max(0, Number(src.attempts) || 0),
      maxAttempts: Math.max(1, Number(src.maxAttempts) || 3),
      memoryWritten: typeof src.memoryWritten === 'boolean' ? src.memoryWritten : (savedIds.length > 0),
      savedMemoryIds: savedIds,
      lastError: sanitizeTaskErrorText(src.lastError),
      resultSummary: String(src.resultSummary || '').slice(0, 200),
      diagnostics: src.diagnostics && typeof src.diagnostics === 'object' ? deepClone(src.diagnostics) : null,
      createdAt: Number(src.createdAt) || Date.now(),
      updatedAt: Number(src.updatedAt) || Date.now(),
      nextRetryAt: Number(src.nextRetryAt) || 0
    };
  }

  async function listMemoryTasks() {
    var tasks = await dbGetConfig(KEYS.MEMORY_TASKS);
    return Array.isArray(tasks) ? tasks.map(normalizeMemoryTaskRecord) : [];
  }

  async function saveMemoryTasks(tasks) {
    var arr = Array.isArray(tasks) ? tasks.slice(0, 40).map(normalizeMemoryTaskRecord) : [];
    return await dbPutConfig(KEYS.MEMORY_TASKS, arr);
  }

  async function enqueueMemoryTask(taskData) {
    var src = taskData && typeof taskData === 'object' ? taskData : {};
    var tasks = await listMemoryTasks();
    var turnKey = String(src.turnKey || '').trim();
    if (turnKey) {
      var dup = tasks.find(function(t) {
        return t && t.turnKey === turnKey && (
          t.status === 'pending' || t.status === 'running' || t.status === 'saved' || t.status === 'skipped'
        );
      });
      if (dup) return dup;
    }
    var now = Date.now();
    var task = normalizeMemoryTaskRecord({
      id: src.id || generateTaskId(),
      type: src.type || 'extract_memory',
      turnKey: turnKey,
      chatId: src.chatId || '',
      chatTitle: src.chatTitle || '',
      projectId: src.projectId || '',
      userId: src.userId || 'local_user',
      payload: src.payload || {},
      status: src.status || 'pending',
      attempts: src.attempts || 0,
      maxAttempts: Math.max(1, Number(src.maxAttempts) || 3),
      memoryWritten: !!src.memoryWritten,
      savedMemoryIds: Array.isArray(src.savedMemoryIds) ? src.savedMemoryIds : [],
      lastError: src.lastError || '',
      resultSummary: src.resultSummary || '',
      diagnostics: src.diagnostics && typeof src.diagnostics === 'object' ? src.diagnostics : null,
      createdAt: src.createdAt || now,
      updatedAt: src.updatedAt || now,
      nextRetryAt: src.nextRetryAt || 0
    });
    tasks.unshift(task);
    await saveMemoryTasks(tasks);
    return task;
  }

  async function updateMemoryTask(taskId, patch) {
    if (!taskId) return null;
    var tasks = await listMemoryTasks();
    var idx = tasks.findIndex(function(t) { return t && t.id === taskId; });
    if (idx === -1) return null;
    var merged = Object.assign({}, tasks[idx], patch || {}, {
      id: tasks[idx].id,
      updatedAt: Date.now()
    });
    if (patch && patch.diagnostics && typeof patch.diagnostics === 'object') {
      merged.diagnostics = Object.assign({}, tasks[idx].diagnostics || {}, patch.diagnostics);
    }
    if (patch && patch.lastError !== undefined) {
      merged.lastError = sanitizeTaskErrorText(patch.lastError);
    }
    var next = normalizeMemoryTaskRecord(merged);
    tasks[idx] = next;
    await saveMemoryTasks(tasks);
    return next;
  }

  async function clearFinishedMemoryTasks() {
    var tasks = await listMemoryTasks();
    var active = tasks.filter(function(t) {
      return t && (t.status === 'pending' || t.status === 'running' || t.status === 'retry_waiting');
    });
    await saveMemoryTasks(active);
    return active;
  }

  // ===== 9. 世界书持久化存储（独立隔离于记忆、摘要、预设及主库其他模块） =====
  function generateWorldBookId() {
    return 'wb_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 7);
  }

  function generateWorldBookEntryId() {
    return 'wbe_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 7);
  }

  function getNextWorldBookEntryUid(entries) {
    var list = Array.isArray(entries) ? entries : [];
    var used = {};
    for (var i = 0; i < list.length; i++) {
      var u = list[i] && Number(list[i].uid);
      if (Number.isInteger(u) && u >= 0) used[u] = true;
    }
    var next = 0;
    while (used[next]) next++;
    return next;
  }

  function normalizeWorldBookKeywords(raw) {
    var list = [];
    if (Array.isArray(raw)) {
      list = raw;
    } else if (typeof raw === 'string') {
      list = raw.split(/[\n,，、]+/);
    }
    var seen = {};
    var out = [];
    for (var i = 0; i < list.length; i++) {
      var item = String(list[i] == null ? '' : list[i]).trim();
      if (!item || seen[item]) continue;
      seen[item] = true;
      out.push(item);
    }
    return out;
  }

  function normalizeWorldBookEntry(raw, fallbackUid) {
    var src = raw && typeof raw === 'object' ? deepClone(raw) : {};
    var now = Date.now();
    var id = String(src.id || generateWorldBookEntryId()).trim();
    var uidNum = Number(src.uid);
    var uid = (Number.isInteger(uidNum) && uidNum >= 0) ? uidNum : (Number.isInteger(fallbackUid) && fallbackUid >= 0 ? fallbackUid : 0);
    var comment = String(src.comment != null ? src.comment : (src.name != null ? src.name : '')).trim().slice(0, 120);
    var content = String(src.content != null ? src.content : '').replace(/\r\n/g, '\n');
    var disable = typeof src.disable === 'boolean'
      ? src.disable
      : (typeof src.enabled === 'boolean' ? !src.enabled : false);
    var constant = src.constant === true;
    var key = normalizeWorldBookKeywords(src.key !== undefined ? src.key : src.keys);
    var rawOrder = src.order !== undefined ? src.order : src.insertion_order;
    var orderNum = (rawOrder !== '' && rawOrder !== null && rawOrder !== undefined) ? Number(rawOrder) : NaN;
    var order = Number.isFinite(orderNum) ? Math.round(orderNum) : 100;
    var createdAt = Number(src.createdAt) || now;
    var updatedAt = Number(src.updatedAt) || createdAt;
    return Object.assign(src, {
      id: id,
      uid: uid,
      comment: comment,
      content: content,
      disable: disable,
      constant: constant,
      key: key,
      order: order,
      createdAt: createdAt,
      updatedAt: updatedAt
    });
  }

  function normalizeWorldBookRecord(raw, fallbackId) {
    var src = raw && typeof raw === 'object' ? raw : {};
    var now = Date.now();
    var id = String(src.id || fallbackId || generateWorldBookId()).trim();
    var name = String(src.name || '').trim().slice(0, 80) || '未命名世界书';
    var description = String(src.description || '').replace(/\r\n/g, '\n').trim().slice(0, 500);
    var rawEntries = Array.isArray(src.entries) ? src.entries : [];
    var seenIds = {};
    var entries = [];
    for (var i = 0; i < rawEntries.length; i++) {
      if (!rawEntries[i] || typeof rawEntries[i] !== 'object') continue;
      var normEntry = normalizeWorldBookEntry(rawEntries[i], i);
      if (seenIds[normEntry.id]) {
        normEntry.id = generateWorldBookEntryId();
      }
      seenIds[normEntry.id] = true;
      entries.push(normEntry);
    }
    var extraFields = src.extraFields && typeof src.extraFields === 'object' && !Array.isArray(src.extraFields)
      ? deepClone(src.extraFields)
      : {};
    var createdAt = Number(src.createdAt) || now;
    var updatedAt = Number(src.updatedAt) || createdAt;
    return {
      id: id,
      name: name,
      description: description,
      enabled: src.enabled !== false,
      globalEnabled: src.globalEnabled === true,
      entries: entries,
      extraFields: extraFields,
      createdAt: createdAt,
      updatedAt: updatedAt
    };
  }

  async function listWorldBooks() {
    var ids = await dbGetConfig(KEYS.WORLDBOOK_IDS);
    if (!Array.isArray(ids)) ids = [];
    var items = [];
    for (var i = 0; i < ids.length; i++) {
      var id = ids[i];
      if (!id) continue;
      var raw = await dbGetConfig(KEYS.WORLDBOOK_PREFIX + id);
      if (raw && typeof raw === 'object') {
        items.push(normalizeWorldBookRecord(raw, id));
      }
    }
    items.sort(function(a, b) {
      return (b.updatedAt || b.createdAt || 0) - (a.updatedAt || a.createdAt || 0);
    });
    return items;
  }

  async function getWorldBook(id) {
    if (!id) return null;
    var raw = await dbGetConfig(KEYS.WORLDBOOK_PREFIX + id);
    if (!raw || typeof raw !== 'object') return null;
    return normalizeWorldBookRecord(raw, id);
  }

  async function createWorldBook(data) {
    var ids = await dbGetConfig(KEYS.WORLDBOOK_IDS);
    if (!Array.isArray(ids)) ids = [];
    var now = Date.now();
    var src = data && typeof data === 'object' ? data : {};
    var record = normalizeWorldBookRecord(Object.assign({}, src, {
      id: src.id || generateWorldBookId(),
      entries: Array.isArray(src.entries) ? src.entries : [],
      createdAt: Number(src.createdAt) || now,
      updatedAt: Number(src.updatedAt) || now
    }));
    await dbPutConfig(KEYS.WORLDBOOK_PREFIX + record.id, record);
    if (ids.indexOf(record.id) === -1) {
      ids.unshift(record.id);
      await dbPutConfig(KEYS.WORLDBOOK_IDS, ids);
    }
    return record;
  }

  async function updateWorldBook(id, patch) {
    if (!id) return null;
    var existing = await getWorldBook(id);
    if (!existing) return null;
    var p = patch && typeof patch === 'object' ? patch : {};
    var merged = Object.assign({}, existing, p, {
      id: existing.id,
      createdAt: existing.createdAt,
      updatedAt: Date.now()
    });
    var next = normalizeWorldBookRecord(merged, existing.id);
    await dbPutConfig(KEYS.WORLDBOOK_PREFIX + next.id, next);
    return next;
  }

  async function deleteWorldBook(id) {
    if (!id) return false;
    var ids = await dbGetConfig(KEYS.WORLDBOOK_IDS);
    if (!Array.isArray(ids)) ids = [];
    var nextIds = ids.filter(function(item) { return item !== id; });
    await dbDeleteConfig(KEYS.WORLDBOOK_PREFIX + id);
    await dbPutConfig(KEYS.WORLDBOOK_IDS, nextIds);

    // 同步清理所有预设中指向已删除世界书的失效绑定，不影响其他绑定
    try {
      var presetIds = await dbGetConfig(KEYS.PRESET_IDS);
      if (Array.isArray(presetIds) && presetIds.length) {
        for (var i = 0; i < presetIds.length; i++) {
          var pid = presetIds[i];
          if (!pid) continue;
          var rawPreset = await dbGetConfig(KEYS.PRESET_PREFIX + pid);
          if (!rawPreset || typeof rawPreset !== 'object') continue;
          var oldWbIds = normalizeWorldBookIdList(rawPreset.worldBookIds);
          if (oldWbIds.indexOf(id) !== -1) {
            var nextPreset = normalizePreset(Object.assign({}, rawPreset, {
              worldBookIds: oldWbIds.filter(function(wbId) { return wbId !== id; })
            }), pid);
            await dbPutConfig(KEYS.PRESET_PREFIX + pid, nextPreset);
          }
        }
      }
    } catch (_) {}

    return true;
  }

  async function setWorldBookEnabled(id, enabled) {
    if (!id) return null;
    var existing = await getWorldBook(id);
    if (!existing) return null;
    var next = normalizeWorldBookRecord(Object.assign({}, existing, {
      id: existing.id,
      enabled: enabled !== false,
      createdAt: existing.createdAt,
      updatedAt: existing.updatedAt
    }), existing.id);
    await dbPutConfig(KEYS.WORLDBOOK_PREFIX + next.id, next);
    return next;
  }

  async function setWorldBookGlobalEnabled(id, globalEnabled) {
    if (!id) return null;
    var existing = await getWorldBook(id);
    if (!existing) return null;
    var next = normalizeWorldBookRecord(Object.assign({}, existing, {
      id: existing.id,
      globalEnabled: globalEnabled === true,
      createdAt: existing.createdAt,
      updatedAt: existing.updatedAt
    }), existing.id);
    await dbPutConfig(KEYS.WORLDBOOK_PREFIX + next.id, next);
    return next;
  }

  async function listGlobalWorldBooks() {
    var list = await listWorldBooks();
    return list.filter(function(item) {
      return item && item.enabled !== false && item.globalEnabled === true;
    });
  }

  function resolveEffectiveWorldBooksFromData(preset, allWorldBooks) {
    var booksList = Array.isArray(allWorldBooks) ? allWorldBooks : [];
    var byId = {};
    var globalBooks = [];
    for (var i = 0; i < booksList.length; i++) {
      var wb = booksList[i];
      if (!wb || !wb.id) continue;
      if (wb.enabled === false) continue;
      byId[wb.id] = wb;
      if (wb.globalEnabled === true) {
        globalBooks.push(wb);
      }
    }

    var isUserPreset = !!(preset && preset.category === 'user');
    var boundIds = isUserPreset ? [] : normalizeWorldBookIdList(preset && preset.worldBookIds);
    var presetBooks = [];
    for (var j = 0; j < boundIds.length; j++) {
      var matched = byId[boundIds[j]];
      if (matched) {
        presetBooks.push(matched);
      }
    }

    var seen = {};
    var mergedBooks = [];
    for (var g = 0; g < globalBooks.length; g++) {
      var gb = globalBooks[g];
      if (!seen[gb.id]) {
        seen[gb.id] = true;
        mergedBooks.push(gb);
      }
    }
    for (var p = 0; p < presetBooks.length; p++) {
      var pb = presetBooks[p];
      if (!seen[pb.id]) {
        seen[pb.id] = true;
        mergedBooks.push(pb);
      }
    }

    return {
      books: mergedBooks,
      globalBooks: globalBooks,
      presetBooks: presetBooks,
      globalCount: globalBooks.length,
      presetCount: presetBooks.length,
      effectiveCount: mergedBooks.length
    };
  }

  async function resolveEffectiveWorldBooksForPreset(presetOrId, allWorldBooksOpt) {
    var preset = null;
    if (typeof presetOrId === 'string' && presetOrId.trim()) {
      preset = await getPreset(presetOrId.trim());
    } else if (presetOrId && typeof presetOrId === 'object') {
      preset = presetOrId;
    }
    var allBooks = Array.isArray(allWorldBooksOpt) ? allWorldBooksOpt : await listWorldBooks();
    return resolveEffectiveWorldBooksFromData(preset, allBooks);
  }

  function buildWorldBookMatchHaystack(options) {
    if (typeof options === 'string') {
      return options.trim();
    }
    var opts = options && typeof options === 'object' ? options : {};
    var parts = [];
    var messages = Array.isArray(opts.messages) ? opts.messages : [];
    if (messages.length) {
      var rawDepth = opts.scanDepth;
      var scanDepth = rawDepth === 'all' || rawDepth === 0
        ? messages.length
        : (Number.isFinite(Number(rawDepth)) && Number(rawDepth) > 0 ? Math.floor(Number(rawDepth)) : 6);
      var startIdx = Math.max(0, messages.length - scanDepth);
      for (var i = startIdx; i < messages.length; i++) {
        var msg = messages[i];
        if (msg && typeof msg === 'object' && msg.role === 'system') continue;
        var msgText = typeof msg === 'string'
          ? msg
          : (msg && msg.content != null ? String(msg.content) : '');
        msgText = msgText.trim();
        if (msgText) parts.push(msgText);
      }
    }
    var directTexts = [opts.text, opts.userInput, opts.query];
    for (var j = 0; j < directTexts.length; j++) {
      var dt = directTexts[j] != null ? String(directTexts[j]).trim() : '';
      if (dt) parts.push(dt);
    }
    return parts.join('\n').trim();
  }

  function formatMatchedWorldBookEntries(matchedEntries) {
    var list = Array.isArray(matchedEntries) ? matchedEntries : [];
    if (!list.length) return '';
    var blocks = [];
    for (var i = 0; i < list.length; i++) {
      var item = list[i];
      if (!item || !item.content) continue;
      var title = String(item.comment || '').trim();
      var content = String(item.content || '').trim();
      if (!content) continue;
      blocks.push(title ? ('[' + title + ']\n' + content) : content);
    }
    return blocks.join('\n\n');
  }

  function matchWorldBookEntriesFromData(options) {
    var opts = options && typeof options === 'object' ? options : {};
    var rawPreset = opts.preset && typeof opts.preset === 'object' ? opts.preset : null;
    var isUserPreset = !!(rawPreset && rawPreset.category === 'user');
    var preset = isUserPreset ? null : rawPreset;
    var allWorldBooks = Array.isArray(opts.worldBooks) ? opts.worldBooks : [];

    var effectiveInfo = Array.isArray(opts.effectiveWorldBooks)
      ? {
          books: opts.effectiveWorldBooks,
          globalBooks: opts.effectiveWorldBooks.filter(function(b) { return b && b.globalEnabled === true; }),
          presetBooks: opts.effectiveWorldBooks.filter(function(b) { return b && b.globalEnabled !== true; })
        }
      : resolveEffectiveWorldBooksFromData(preset, allWorldBooks);

    var globalIdSet = {};
    var presetIdSet = {};
    var rawGlobal = Array.isArray(effectiveInfo.globalBooks) ? effectiveInfo.globalBooks : [];
    var rawPreset = Array.isArray(effectiveInfo.presetBooks) ? effectiveInfo.presetBooks : [];
    for (var gi = 0; gi < rawGlobal.length; gi++) {
      if (rawGlobal[gi] && rawGlobal[gi].id) globalIdSet[rawGlobal[gi].id] = true;
    }
    for (var pi = 0; pi < rawPreset.length; pi++) {
      if (rawPreset[pi] && rawPreset[pi].id) presetIdSet[rawPreset[pi].id] = true;
    }

    // 仅保留已启用且去重后的有效世界书
    var enabledBooks = [];
    var seenBookIds = {};
    var enabledGlobalCount = 0;
    var enabledPresetCount = 0;
    var rawBooks = Array.isArray(effectiveInfo.books) ? effectiveInfo.books : [];
    for (var bi = 0; bi < rawBooks.length; bi++) {
      var wb = rawBooks[bi];
      if (!wb || typeof wb !== 'object' || !wb.id) continue;
      if (wb.enabled === false) continue;
      if (seenBookIds[wb.id]) continue;
      seenBookIds[wb.id] = true;
      enabledBooks.push(wb);
      if (globalIdSet[wb.id]) enabledGlobalCount++;
      if (presetIdSet[wb.id]) enabledPresetCount++;
    }

    var haystack = buildWorldBookMatchHaystack(opts);
    var haystackLower = haystack.toLowerCase();

    var seenEntryKeys = {};
    var rawMatched = [];
    var diagnostics = [];
    var seq = 0;

    // 单次遍历记录已关闭或未生效的世界书诊断信息（供后续注入面板直接使用，不重复匹配）
    for (var dbi = 0; dbi < allWorldBooks.length; dbi++) {
      var dbgBook = allWorldBooks[dbi];
      if (!dbgBook || typeof dbgBook !== 'object' || !dbgBook.id) continue;
      if (seenBookIds[dbgBook.id]) continue;
      var dbgSkip = dbgBook.enabled === false ? 'book_disabled' : 'book_not_effective';
      diagnostics.push({
        bookId: dbgBook.id,
        bookName: dbgBook.name || '未命名世界书',
        bookSource: dbgBook.globalEnabled === true ? 'global' : 'unbound',
        bookEnabled: dbgBook.enabled !== false,
        entryId: '',
        uid: null,
        comment: '',
        enabled: false,
        constant: false,
        triggerType: 'none',
        matchedKeywords: [],
        injected: false,
        skipReason: dbgSkip,
        order: 100,
        content: ''
      });
    }

    for (var i = 0; i < enabledBooks.length; i++) {
      var book = enabledBooks[i];
      var isInGlobal = !!globalIdSet[book.id];
      var isInPreset = !!presetIdSet[book.id];
      var bookSource = (isInGlobal && isInPreset) ? 'both' : (isInGlobal ? 'global' : 'preset');
      var entries = Array.isArray(book.entries) ? book.entries : [];

      for (var ei = 0; ei < entries.length; ei++) {
        var rawEntry = entries[ei];
        if (!rawEntry || typeof rawEntry !== 'object') continue;
        var entry = normalizeWorldBookEntry(rawEntry, ei);
        var entryOrder = Number.isFinite(Number(entry.order)) ? Math.round(Number(entry.order)) : 100;
        var entryBaseDiag = {
          bookId: book.id,
          bookName: book.name || '未命名世界书',
          bookSource: bookSource,
          bookEnabled: true,
          entryId: entry.id,
          uid: entry.uid,
          comment: entry.comment || '',
          enabled: entry.disable !== true,
          constant: entry.constant === true,
          triggerType: entry.constant === true ? 'constant' : 'keyword',
          matchedKeywords: [],
          injected: false,
          skipReason: '',
          order: entryOrder,
          content: ''
        };

        // 仅匹配已启用且正文非空的词条
        if (entry.disable === true) {
          entryBaseDiag.skipReason = 'entry_disabled';
          diagnostics.push(entryBaseDiag);
          continue;
        }
        var trimmedContent = String(entry.content || '').trim();
        if (!trimmedContent) {
          entryBaseDiag.skipReason = 'empty_content';
          diagnostics.push(entryBaseDiag);
          continue;
        }

        // 防止同一词条重复匹配
        var entryDedupKey = book.id + '::' + (entry.id || ('uid_' + entry.uid));
        if (seenEntryKeys[entryDedupKey]) {
          entryBaseDiag.skipReason = 'duplicate_entry';
          diagnostics.push(entryBaseDiag);
          continue;
        }

        var matched = false;
        var triggerType = 'keyword';
        var matchedKeywords = [];
        var keywords = [];

        if (entry.constant === true) {
          matched = true;
          triggerType = 'constant';
        } else {
          keywords = normalizeWorldBookKeywords(entry.key);
          if (!keywords.length) {
            entryBaseDiag.skipReason = 'no_keywords';
            diagnostics.push(entryBaseDiag);
            continue;
          }
          if (!haystackLower) {
            entryBaseDiag.skipReason = 'no_haystack';
            diagnostics.push(entryBaseDiag);
            continue;
          }
          for (var ki = 0; ki < keywords.length; ki++) {
            var kw = keywords[ki];
            if (!kw) continue;
            if (haystackLower.indexOf(kw.toLowerCase()) !== -1) {
              matchedKeywords.push(kw);
            }
          }
          if (matchedKeywords.length > 0) {
            matched = true;
            triggerType = 'keyword';
          }
        }

        if (!matched) {
          entryBaseDiag.skipReason = 'keyword_not_matched';
          diagnostics.push(entryBaseDiag);
          continue;
        }

        seenEntryKeys[entryDedupKey] = true;
        entryBaseDiag.triggerType = triggerType;
        entryBaseDiag.matchedKeywords = matchedKeywords.slice();
        entryBaseDiag.injected = true;
        entryBaseDiag.skipReason = '';
        entryBaseDiag.content = trimmedContent;
        diagnostics.push(entryBaseDiag);

        rawMatched.push({
          id: entry.id,
          uid: entry.uid,
          bookId: book.id,
          bookName: book.name || '未命名世界书',
          bookSource: bookSource,
          comment: entry.comment || '',
          content: trimmedContent,
          order: entryOrder,
          constant: entry.constant === true,
          triggerType: triggerType,
          matchedKeywords: matchedKeywords,
          _seq: seq++
        });
      }
    }

    var sortDesc = opts.sortDirection === 'desc';
    rawMatched.sort(function(a, b) {
      var diff = sortDesc ? (b.order - a.order) : (a.order - b.order);
      if (diff !== 0) return diff;
      return a._seq - b._seq;
    });

    var constantCount = 0;
    var keywordCount = 0;
    var matchedEntries = rawMatched.map(function(item) {
      if (item.triggerType === 'constant') constantCount++;
      else keywordCount++;
      return {
        id: item.id,
        uid: item.uid,
        bookId: item.bookId,
        bookName: item.bookName,
        bookSource: item.bookSource,
        comment: item.comment,
        content: item.content,
        order: item.order,
        constant: item.constant,
        triggerType: item.triggerType,
        matchedKeywords: item.matchedKeywords.slice()
      };
    });

    return {
      presetId: preset ? String(preset.id || '') : '',
      presetName: preset ? String(preset.name || '') : '',
      effectiveBooks: enabledBooks,
      effectiveBookIds: enabledBooks.map(function(b) { return b.id; }),
      effectiveBookCount: enabledBooks.length,
      globalBookCount: enabledGlobalCount,
      presetBookCount: enabledPresetCount,
      matchedEntries: matchedEntries,
      matchedCount: matchedEntries.length,
      constantCount: constantCount,
      keywordCount: keywordCount,
      formattedText: formatMatchedWorldBookEntries(matchedEntries),
      diagnostics: diagnostics
    };
  }

  async function matchWorldBookEntries(options) {
    var opts = options && typeof options === 'object' ? options : {};
    var preset = null;
    var explicitPresetId = (typeof opts.presetId === 'string' && opts.presetId.trim()) ? opts.presetId.trim() : '';
    var snapshotPreset = (opts.preset && typeof opts.preset === 'object') ? opts.preset : null;
    var lookupId = explicitPresetId || (snapshotPreset && snapshotPreset.id ? String(snapshotPreset.id).trim() : '');
    if (lookupId && opts.usePresetSnapshotOnly !== true) {
      var latestPreset = await getPreset(lookupId);
      if (latestPreset) {
        preset = latestPreset;
      } else if (snapshotPreset) {
        preset = snapshotPreset;
      }
    } else if (snapshotPreset) {
      preset = snapshotPreset;
    }
    if (preset && preset.category === 'user') {
      preset = null;
    }
    var worldBooks = Array.isArray(opts.worldBooks) ? opts.worldBooks : await listWorldBooks();
    return matchWorldBookEntriesFromData(Object.assign({}, opts, {
      preset: preset,
      worldBooks: worldBooks
    }));
  }

  async function createWorldBookEntry(bookId, data) {
    if (!bookId) return null;
    var book = await getWorldBook(bookId);
    if (!book) return null;
    var entries = Array.isArray(book.entries) ? book.entries.slice() : [];
    var src = data && typeof data === 'object' ? data : {};
    var now = Date.now();
    var nextUid = getNextWorldBookEntryUid(entries);
    var entry = normalizeWorldBookEntry(Object.assign({}, src, {
      id: src.id || generateWorldBookEntryId(),
      uid: (src.uid != null && Number.isInteger(Number(src.uid)) && Number(src.uid) >= 0) ? Number(src.uid) : nextUid,
      createdAt: Number(src.createdAt) || now,
      updatedAt: Number(src.updatedAt) || now
    }), nextUid);
    entries.unshift(entry);
    var updatedBook = await updateWorldBook(bookId, { entries: entries });
    return { book: updatedBook, entry: entry };
  }

  async function updateWorldBookEntry(bookId, entryId, patch) {
    if (!bookId || !entryId) return null;
    var book = await getWorldBook(bookId);
    if (!book) return null;
    var entries = Array.isArray(book.entries) ? book.entries.slice() : [];
    var idx = entries.findIndex(function(item) { return item && item.id === entryId; });
    if (idx === -1) return null;
    var existing = entries[idx];
    var p = patch && typeof patch === 'object' ? Object.assign({}, patch) : {};
    if (typeof p.disable !== 'boolean' && typeof p.enabled === 'boolean') {
      p.disable = !p.enabled;
    }
    var nextEntry = normalizeWorldBookEntry(Object.assign({}, existing, p, {
      id: existing.id,
      createdAt: existing.createdAt,
      updatedAt: Date.now()
    }), existing.uid);
    entries[idx] = nextEntry;
    var updatedBook = await updateWorldBook(bookId, { entries: entries });
    return { book: updatedBook, entry: nextEntry };
  }

  async function deleteWorldBookEntry(bookId, entryId) {
    if (!bookId || !entryId) return null;
    var book = await getWorldBook(bookId);
    if (!book) return null;
    var entries = Array.isArray(book.entries) ? book.entries : [];
    var nextEntries = entries.filter(function(item) { return item && item.id !== entryId; });
    if (nextEntries.length === entries.length) return null;
    return await updateWorldBook(bookId, { entries: nextEntries });
  }

  function buildWorldBookExportFilename(book) {
    var rawName = String((book && book.name) || '').trim();
    var safeName = rawName
      .replace(/[\\/:*?"<>|\r\n\t]+/g, '_')
      .replace(/^\.+|\.+$/g, '')
      .trim()
      .slice(0, 64);
    return (safeName || '世界书') + '.json';
  }

  function buildWorldBookExportJson(book) {
    var norm = normalizeWorldBookRecord(book || {});
    var payload = {
      format: 'zhiyu_worldbook',
      version: 1,
      exportedAt: Date.now(),
      worldbook: {
        name: norm.name,
        description: norm.description,
        enabled: norm.enabled !== false,
        globalEnabled: norm.globalEnabled === true,
        entries: norm.entries.map(function(entry, idx) {
          return normalizeWorldBookEntry(entry, idx);
        })
      }
    };
    return JSON.stringify(payload, null, 2);
  }

  function stripUnsafeJsonKeys(val) {
    if (Array.isArray(val)) {
      return val.map(stripUnsafeJsonKeys);
    }
    if (val && typeof val === 'object') {
      var out = {};
      var keys = Object.keys(val);
      for (var i = 0; i < keys.length; i++) {
        var k = keys[i];
        if (k === '__proto__' || k === 'constructor' || k === 'prototype') continue;
        out[k] = stripUnsafeJsonKeys(val[k]);
      }
      return out;
    }
    return val;
  }

  function parseWorldBookImportJson(rawText) {
    var text = String(rawText == null ? '' : rawText).trim();
    if (!text) {
      return { ok: false, error: '导入失败：文件内容为空' };
    }
    var parsed;
    try {
      parsed = JSON.parse(text);
    } catch (_) {
      return { ok: false, error: '导入失败：JSON 文件格式无效' };
    }
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return { ok: false, error: '导入失败：文件内容不是有效的 JSON 对象' };
    }
    var safeParsed = stripUnsafeJsonKeys(parsed);
    if (safeParsed.format !== 'zhiyu_worldbook' || Number(safeParsed.version) !== 1) {
      return { ok: false, error: '导入失败：仅支持知屿世界书 JSON 格式（zhiyu_worldbook v1）' };
    }
    var wb = safeParsed.worldbook;
    if (!wb || typeof wb !== 'object' || Array.isArray(wb)) {
      return { ok: false, error: '导入失败：缺少有效的 worldbook 数据结构' };
    }
    var bookName = String(wb.name || '').trim();
    if (!bookName) {
      return { ok: false, error: '导入失败：世界书名称缺失' };
    }
    if (!Array.isArray(wb.entries)) {
      return { ok: false, error: '导入失败：词条列表格式无效' };
    }
    var normalizedEntries = [];
    for (var i = 0; i < wb.entries.length; i++) {
      var rawEntry = wb.entries[i];
      if (!rawEntry || typeof rawEntry !== 'object' || Array.isArray(rawEntry)) {
        return { ok: false, error: '导入失败：第 ' + (i + 1) + ' 条词条格式无效' };
      }
      var clonedEntry = Object.assign({}, rawEntry, {
        id: generateWorldBookEntryId()
      });
      normalizedEntries.push(normalizeWorldBookEntry(clonedEntry, i));
    }
    return {
      ok: true,
      book: {
        name: bookName.slice(0, 80),
        description: String(wb.description || '').replace(/\r\n/g, '\n').trim().slice(0, 500),
        enabled: wb.enabled !== false,
        globalEnabled: wb.globalEnabled === true,
        entries: normalizedEntries,
        extraFields: wb.extraFields && typeof wb.extraFields === 'object' && !Array.isArray(wb.extraFields)
          ? deepClone(wb.extraFields)
          : {}
      }
    };
  }

  async function importWorldBookFromJson(rawText) {
    var parsed = parseWorldBookImportJson(rawText);
    if (!parsed.ok) {
      return parsed;
    }
    var created = await createWorldBook({
      id: generateWorldBookId(),
      name: parsed.book.name,
      description: parsed.book.description,
      enabled: parsed.book.enabled,
      globalEnabled: parsed.book.globalEnabled === true,
      entries: parsed.book.entries,
      extraFields: parsed.book.extraFields
    });
    return {
      ok: true,
      book: created,
      entryCount: Array.isArray(created.entries) ? created.entries.length : 0
    };
  }

  async function importWorldBookFromTxt(rawText, filename) {
    var content = String(rawText == null ? '' : rawText)
      .replace(/^\uFEFF/, '')
      .replace(/\r\n?/g, '\n')
      .trim();
    if (!content) {
      return { ok: false, error: '导入失败：TXT 文件内容为空' };
    }
    var rawFilename = String(filename || '').split(/[\\/]/).pop() || '';
    var bookName = rawFilename.replace(/\.txt$/i, '').trim().slice(0, 80) || '未命名世界书';
    var now = Date.now();
    var entry = normalizeWorldBookEntry({
      id: generateWorldBookEntryId(),
      uid: 0,
      comment: '正文',
      content: content,
      disable: false,
      constant: true,
      key: [],
      order: 100,
      createdAt: now,
      updatedAt: now
    }, 0);
    var created = await createWorldBook({
      id: generateWorldBookId(),
      name: bookName,
      description: '',
      enabled: true,
      entries: [entry],
      extraFields: {}
    });
    return {
      ok: true,
      book: created,
      entryCount: Array.isArray(created.entries) ? created.entries.length : 0
    };
  }

  function decodeXmlEntities(str) {
    return String(str || '')
      .replace(/&#x([0-9a-fA-F]+);/g, function(_, hex) {
        var code = parseInt(hex, 16);
        return Number.isFinite(code) ? String.fromCodePoint(code) : '';
      })
      .replace(/&#(\d+);/g, function(_, dec) {
        var code = parseInt(dec, 10);
        return Number.isFinite(code) ? String.fromCodePoint(code) : '';
      })
      .replace(/&lt;/g, '<')
      .replace(/&gt;/g, '>')
      .replace(/&quot;/g, '"')
      .replace(/&apos;/g, '\'')
      .replace(/&amp;/g, '&');
  }

  function extractTextFromWordXml(xmlStr) {
    var src = String(xmlStr || '');
    if (!src.trim()) return '';

    if (typeof global.DOMParser === 'function') {
      try {
        var parser = new global.DOMParser();
        var doc = parser.parseFromString(src, 'application/xml');
        var parseErr = doc && doc.getElementsByTagName ? doc.getElementsByTagName('parsererror') : null;
        if (parseErr && parseErr.length > 0) {
          throw new Error('XML_PARSE_ERROR');
        }
        var getLocal = function(node) {
          return String((node && (node.localName || node.nodeName)) || '').replace(/^.*:/, '').toLowerCase();
        };
        var collectParagraphText = function(pNode) {
          var buf = '';
          var walkInline = function(node) {
            if (!node || node.nodeType !== 1) return;
            var tag = getLocal(node);
            if (tag === 'del' || tag === 'instrtext' || tag === 'fallback' || tag === 'ppr' || tag === 'rpr') {
              return;
            }
            if (tag === 't') {
              buf += String(node.textContent || '');
              return;
            }
            if (tag === 'br' || tag === 'cr') {
              buf += '\n';
              return;
            }
            if (tag === 'tab') {
              buf += '\t';
              return;
            }
            var children = node.childNodes || [];
            for (var i = 0; i < children.length; i++) {
              walkInline(children[i]);
            }
          };
          walkInline(pNode);
          return buf.replace(/\r\n?/g, '\n');
        };

        var lines = [];
        var walkBlocks = function(container) {
          if (!container || !container.childNodes) return;
          for (var i = 0; i < container.childNodes.length; i++) {
            var child = container.childNodes[i];
            if (!child || child.nodeType !== 1) continue;
            var tag = getLocal(child);
            if (tag === 'del' || tag === 'fallback' || tag === 'sectpr' || tag === 'tblpr' || tag === 'tblgrid') {
              continue;
            }
            if (tag === 'p') {
              lines.push(collectParagraphText(child));
            } else if (tag === 'tbl') {
              var rows = child.childNodes || [];
              for (var r = 0; r < rows.length; r++) {
                var rowNode = rows[r];
                if (!rowNode || rowNode.nodeType !== 1 || getLocal(rowNode) !== 'tr') continue;
                var cellTexts = [];
                var cells = rowNode.childNodes || [];
                for (var c = 0; c < cells.length; c++) {
                  var cellNode = cells[c];
                  if (!cellNode || cellNode.nodeType !== 1 || getLocal(cellNode) !== 'tc') continue;
                  var cellParas = [];
                  var cellChildren = cellNode.childNodes || [];
                  for (var cp = 0; cp < cellChildren.length; cp++) {
                    var cc = cellChildren[cp];
                    if (cc && cc.nodeType === 1 && getLocal(cc) === 'p') {
                      var pt = collectParagraphText(cc).trim();
                      if (pt) cellParas.push(pt);
                    }
                  }
                  if (cellParas.length) cellTexts.push(cellParas.join('\n'));
                }
                if (cellTexts.length) lines.push(cellTexts.join('\t'));
              }
            } else {
              walkBlocks(child);
            }
          }
        };

        var bodyNodes = doc.getElementsByTagName ? doc.getElementsByTagName('w:body') : null;
        var rootEl = (bodyNodes && bodyNodes.length > 0) ? bodyNodes[0] : doc.documentElement;
        if (rootEl) {
          walkBlocks(rootEl);
          return lines
            .join('\n')
            .replace(/[ \t]+\n/g, '\n')
            .replace(/\n{3,}/g, '\n\n')
            .trim();
        }
      } catch (err) {
        if (err && err.message === 'XML_PARSE_ERROR') {
          throw err;
        }
      }
    }

    // 兜底 XML 段落提取（无 DOMParser 环境）
    var cleaned = src
      .replace(/<w:del\b[\s\S]*?<\/w:del>/gi, '')
      .replace(/<w:instrText\b[\s\S]*?<\/w:instrText>/gi, '');
    var pMatches = cleaned.match(/<w:p\b[\s\S]*?<\/w:p>/gi) || [];
    var fallbackLines = [];
    for (var idx = 0; idx < pMatches.length; idx++) {
      var pXml = pMatches[idx]
        .replace(/<w:(?:br|cr)\b[^>]*\/>/gi, '\n')
        .replace(/<w:tab\b[^>]*\/>/gi, '\t');
      var pieces = [];
      var tokenRe = /<w:t\b[^>]*>([\s\S]*?)<\/w:t>|(\n|\t)/gi;
      var m;
      while ((m = tokenRe.exec(pXml)) !== null) {
        if (m[1] !== undefined) {
          pieces.push(decodeXmlEntities(m[1]));
        } else if (m[2] !== undefined) {
          pieces.push(m[2]);
        }
      }
      fallbackLines.push(pieces.join(''));
    }
    return fallbackLines
      .join('\n')
      .replace(/[ \t]+\n/g, '\n')
      .replace(/\n{3,}/g, '\n\n')
      .trim();
  }

  async function importWorldBookFromDocx(arrayBuffer, filename) {
    var JSZipCtor = global.JSZip;
    if (typeof JSZipCtor !== 'function') {
      return { ok: false, error: '导入失败：未检测到 DOCX 解压组件，请刷新页面后重试' };
    }
    if (!arrayBuffer || (arrayBuffer.byteLength !== undefined && arrayBuffer.byteLength === 0)) {
      return { ok: false, error: '导入失败：DOCX 文件为空' };
    }
    var zip;
    try {
      zip = await JSZipCtor.loadAsync(arrayBuffer);
    } catch (_) {
      return { ok: false, error: '导入失败：无法解析该 DOCX 文件，请确认文件未损坏' };
    }
    var docEntry = zip.file('word/document.xml');
    if (!docEntry && zip.files) {
      var zipKeys = Object.keys(zip.files);
      for (var i = 0; i < zipKeys.length; i++) {
        if (String(zipKeys[i]).toLowerCase() === 'word/document.xml') {
          docEntry = zip.files[zipKeys[i]];
          break;
        }
      }
    }
    if (!docEntry) {
      return { ok: false, error: '导入失败：DOCX 文件缺少正文内容（word/document.xml）' };
    }
    var xmlText = '';
    try {
      xmlText = await docEntry.async('string');
    } catch (_) {
      return { ok: false, error: '导入失败：读取 DOCX 正文失败' };
    }
    var extractedText = '';
    try {
      extractedText = extractTextFromWordXml(xmlText);
    } catch (_) {
      return { ok: false, error: '导入失败：DOCX 文档结构损坏，无法提取正文' };
    }
    if (!extractedText) {
      return { ok: false, error: '导入失败：DOCX 文档中没有可提取的正文内容' };
    }

    var rawFilename = String(filename || '').split(/[\\/]/).pop() || '';
    var bookName = rawFilename.replace(/\.docx$/i, '').trim().slice(0, 80) || '未命名世界书';
    var now = Date.now();
    var entry = normalizeWorldBookEntry({
      id: generateWorldBookEntryId(),
      uid: 0,
      comment: '正文',
      content: extractedText,
      disable: false,
      constant: true,
      key: [],
      order: 100,
      createdAt: now,
      updatedAt: now
    }, 0);
    var created = await createWorldBook({
      id: generateWorldBookId(),
      name: bookName,
      description: '',
      enabled: true,
      entries: [entry],
      extraFields: {}
    });
    return {
      ok: true,
      book: created,
      entryCount: Array.isArray(created.entries) ? created.entries.length : 0
    };
  }

  var CP1252_HIGH_MAP = {
    0x80: 0x20AC, 0x82: 0x201A, 0x83: 0x0192, 0x84: 0x201E, 0x85: 0x2026,
    0x86: 0x2020, 0x87: 0x2021, 0x88: 0x02C6, 0x89: 0x2030, 0x8A: 0x0160,
    0x8B: 0x2039, 0x8C: 0x0152, 0x8E: 0x017D, 0x91: 0x2018, 0x92: 0x2019,
    0x93: 0x201C, 0x94: 0x201D, 0x95: 0x2022, 0x96: 0x2013, 0x97: 0x2014,
    0x98: 0x02DC, 0x99: 0x2122, 0x9A: 0x0161, 0x9B: 0x203A, 0x9C: 0x0153,
    0x9E: 0x017E, 0x9F: 0x0178
  };

  function decodeCp1252Bytes(bytes, start, length) {
    var end = Math.min(bytes.length, start + length);
    var out = '';
    for (var i = start; i < end; i++) {
      var b = bytes[i];
      out += String.fromCharCode(CP1252_HIGH_MAP[b] || b);
    }
    return out;
  }

  function decodeUtf16LeBytes(bytes, start, byteLength) {
    var end = Math.min(bytes.length, start + byteLength);
    var chunks = [];
    var buf = '';
    for (var i = start; i + 1 < end; i += 2) {
      var code = bytes[i] | (bytes[i + 1] << 8);
      buf += String.fromCharCode(code);
      if (buf.length >= 4096) {
        chunks.push(buf);
        buf = '';
      }
    }
    if (buf) chunks.push(buf);
    return chunks.join('');
  }

  function cleanMsDocExtractedText(rawText) {
    var src = String(rawText || '');
    // 处理 Word 域代码：\x13（开始）... \x14（分隔）... \x15（结束），仅保留可见显示文本
    var out = '';
    var stack = [];
    for (var i = 0; i < src.length; i++) {
      var ch = src[i];
      var code = src.charCodeAt(i);
      if (code === 0x13) {
        stack.push({ visible: false });
        continue;
      }
      if (code === 0x14) {
        if (stack.length) stack[stack.length - 1].visible = true;
        continue;
      }
      if (code === 0x15) {
        if (stack.length) stack.pop();
        continue;
      }
      var inHiddenInstr = false;
      for (var s = 0; s < stack.length; s++) {
        if (!stack[s].visible) {
          inHiddenInstr = true;
          break;
        }
      }
      if (!inHiddenInstr) out += ch;
    }

    return out
      .replace(/\r\n/g, '\n')
      .replace(/\x07\x07/g, '\n')
      .replace(/\x07/g, '\t')
      .replace(/\r/g, '\n')
      .replace(/\x0B/g, '\n')
      .replace(/\x0C/g, '\n\n')
      .replace(/[\x00-\x08\x0E-\x1F\x7F]/g, '')
      .replace(/[ \t]+\n/g, '\n')
      .replace(/\n{3,}/g, '\n\n')
      .trim();
  }

  function parseOle2Streams(bytes) {
    if (!bytes || bytes.length < 512) {
      return { ok: false, error: '导入失败：DOC 文件损坏或长度不足' };
    }
    var sig = [0xD0, 0xCF, 0x11, 0xE0, 0xA1, 0xB1, 0x1A, 0xE1];
    for (var si = 0; si < 8; si++) {
      if (bytes[si] !== sig[si]) {
        return { ok: false, error: 'NOT_OLE2' };
      }
    }
    var view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    var sectorShift = view.getUint16(0x1E, true);
    var miniSectorShift = view.getUint16(0x20, true);
    if (sectorShift < 7 || sectorShift > 16 || miniSectorShift < 4 || miniSectorShift > sectorShift) {
      return { ok: false, error: '导入失败：DOC 文件头参数无效' };
    }
    var sectorSize = 1 << sectorShift;
    var miniSectorSize = 1 << miniSectorShift;
    var firstDirSector = view.getUint32(0x30, true);
    var miniCutoff = view.getUint32(0x38, true);
    var firstMiniFatSector = view.getUint32(0x3C, true);
    var numMiniFatSectors = view.getUint32(0x40, true);
    var firstDifatSector = view.getUint32(0x44, true);
    var numDifatSectors = view.getUint32(0x48, true);
    var ENDOFCHAIN = 0xFFFFFFFE;
    var FREESECT = 0xFFFFFFFF;
    var MAXREGSECT = 0xFFFFFFFA;

    var sectorOffset = function(secId) {
      return (secId + 1) * sectorSize;
    };

    var fatSectorIds = [];
    for (var d = 0; d < 109; d++) {
      var sid = view.getUint32(0x4C + d * 4, true);
      if (sid <= MAXREGSECT) fatSectorIds.push(sid);
    }
    var curDifat = firstDifatSector;
    var difatGuard = 0;
    var entriesPerDifat = (sectorSize / 4) - 1;
    while (curDifat <= MAXREGSECT && difatGuard < numDifatSectors + 64) {
      difatGuard++;
      var doff = sectorOffset(curDifat);
      if (doff + sectorSize > bytes.length) break;
      for (var j = 0; j < entriesPerDifat; j++) {
        var fsid = view.getUint32(doff + j * 4, true);
        if (fsid <= MAXREGSECT) fatSectorIds.push(fsid);
      }
      curDifat = view.getUint32(doff + entriesPerDifat * 4, true);
    }

    var fat = [];
    var intsPerSector = sectorSize / 4;
    for (var fi = 0; fi < fatSectorIds.length; fi++) {
      var foff = sectorOffset(fatSectorIds[fi]);
      if (foff + sectorSize > bytes.length) continue;
      for (var k = 0; k < intsPerSector; k++) {
        fat.push(view.getUint32(foff + k * 4, true));
      }
    }

    var readChain = function(startSec, maxBytes) {
      if (startSec > MAXREGSECT) return new Uint8Array(0);
      var chunks = [];
      var total = 0;
      var cur = startSec;
      var seen = {};
      var limit = typeof maxBytes === 'number' && maxBytes >= 0 ? maxBytes : bytes.length;
      while (cur <= MAXREGSECT && !seen[cur] && total < limit) {
        seen[cur] = true;
        var off = sectorOffset(cur);
        if (off >= bytes.length) break;
        var take = Math.min(sectorSize, bytes.length - off, limit - total);
        chunks.push(bytes.subarray(off, off + take));
        total += take;
        cur = cur < fat.length ? fat[cur] : ENDOFCHAIN;
      }
      var merged = new Uint8Array(total);
      var pos = 0;
      for (var ci = 0; ci < chunks.length; ci++) {
        merged.set(chunks[ci], pos);
        pos += chunks[ci].length;
      }
      return merged;
    };

    var dirBytes = readChain(firstDirSector, bytes.length);
    if (dirBytes.length < 128) {
      return { ok: false, error: '导入失败：DOC 目录结构损坏' };
    }
    var dirView = new DataView(dirBytes.buffer, dirBytes.byteOffset, dirBytes.byteLength);
    var dirEntries = [];
    var rootEntry = null;
    for (var off = 0; off + 128 <= dirBytes.length; off += 128) {
      var nameLen = dirView.getUint16(off + 0x40, true);
      var objType = dirBytes[off + 0x42];
      if (objType === 0 || nameLen < 2 || nameLen > 64) continue;
      var name = decodeUtf16LeBytes(dirBytes, off, nameLen - 2);
      var startSector = dirView.getUint32(off + 0x74, true);
      var streamSize = dirView.getUint32(off + 0x78, true);
      var item = { name: name, type: objType, startSector: startSector, size: streamSize };
      dirEntries.push(item);
      if (objType === 5 && !rootEntry) rootEntry = item;
    }

    var miniFat = [];
    if (firstMiniFatSector <= MAXREGSECT && numMiniFatSectors > 0) {
      var mfBytes = readChain(firstMiniFatSector, numMiniFatSectors * sectorSize);
      var mfView = new DataView(mfBytes.buffer, mfBytes.byteOffset, mfBytes.byteLength);
      for (var mi = 0; mi + 4 <= mfBytes.length; mi += 4) {
        miniFat.push(mfView.getUint32(mi, true));
      }
    }
    var miniStream = (rootEntry && rootEntry.startSector <= MAXREGSECT && rootEntry.size > 0)
      ? readChain(rootEntry.startSector, rootEntry.size)
      : new Uint8Array(0);

    var readMiniChain = function(startSec, size) {
      if (startSec > MAXREGSECT || !miniStream.length || !size) return new Uint8Array(0);
      var merged = new Uint8Array(size);
      var pos = 0;
      var cur = startSec;
      var seen = {};
      while (cur <= MAXREGSECT && !seen[cur] && pos < size) {
        seen[cur] = true;
        var moff = cur * miniSectorSize;
        if (moff >= miniStream.length) break;
        var take = Math.min(miniSectorSize, miniStream.length - moff, size - pos);
        merged.set(miniStream.subarray(moff, moff + take), pos);
        pos += take;
        cur = cur < miniFat.length ? miniFat[cur] : ENDOFCHAIN;
        if (cur === FREESECT) break;
      }
      return pos < size ? merged.subarray(0, pos) : merged;
    };

    var streams = {};
    for (var ei = 0; ei < dirEntries.length; ei++) {
      var de = dirEntries[ei];
      if (de.type !== 2) continue;
      streams[de.name] = de.size < miniCutoff
        ? readMiniChain(de.startSector, de.size)
        : readChain(de.startSector, de.size);
    }
    return { ok: true, streams: streams };
  }

  function extractTextFromOle2Doc(bytes) {
    var ole = parseOle2Streams(bytes);
    if (!ole.ok) return ole;
    var wordDoc = ole.streams.WordDocument;
    if (!wordDoc || wordDoc.length < 0x1B0) {
      return { ok: false, error: '导入失败：该文件不是有效的 Word .doc 文档（缺少 WordDocument 流）' };
    }
    var wdView = new DataView(wordDoc.buffer, wordDoc.byteOffset, wordDoc.byteLength);
    var flags = wdView.getUint16(0x0A, true);
    if (flags & 0x0100) {
      return { ok: false, error: '导入失败：该 .doc 文档已加密，无法直接提取正文' };
    }
    var useTable1 = !!(flags & 0x0200);
    var tableStream = ole.streams[useTable1 ? '1Table' : '0Table'] || ole.streams['1Table'] || ole.streams['0Table'];
    var ccpText = wdView.getUint32(0x4C, true);

    if (tableStream && wordDoc.length >= 0x1AA) {
      var fcClx = wdView.getUint32(0x01A2, true);
      var lcbClx = wdView.getUint32(0x01A6, true);
      if (lcbClx > 0 && fcClx + lcbClx <= tableStream.length) {
        var tView = new DataView(tableStream.buffer, tableStream.byteOffset, tableStream.byteLength);
        var pos = fcClx;
        var clxEnd = fcClx + lcbClx;
        while (pos < clxEnd && tableStream[pos] === 0x01) {
          if (pos + 3 > clxEnd) break;
          var cbGrpprl = tView.getUint16(pos + 1, true);
          pos += 3 + cbGrpprl;
        }
        if (pos + 5 <= clxEnd && tableStream[pos] === 0x02) {
          var plcSize = tView.getUint32(pos + 1, true);
          var plcStart = pos + 5;
          if (plcSize >= 16 && plcStart + plcSize <= tableStream.length) {
            var pieceCount = Math.floor((plcSize - 4) / 12);
            var pcdBase = plcStart + (pieceCount + 1) * 4;
            var parts = [];
            for (var pi = 0; pi < pieceCount; pi++) {
              var cpStart = tView.getUint32(plcStart + pi * 4, true);
              var cpEnd = tView.getUint32(plcStart + (pi + 1) * 4, true);
              if (ccpText > 0 && cpStart >= ccpText) break;
              var effEnd = (ccpText > 0 && cpEnd > ccpText) ? ccpText : cpEnd;
              if (effEnd <= cpStart) continue;
              var charCount = effEnd - cpStart;
              var pcdOff = pcdBase + pi * 8;
              if (pcdOff + 8 > tableStream.length) break;
              var fcRaw = tView.getUint32(pcdOff + 2, true);
              var isCompressed = !!(fcRaw & 0x40000000);
              var fcMasked = fcRaw & 0x3FFFFFFF;
              if (isCompressed) {
                var byteOff = fcMasked >>> 1;
                if (byteOff < wordDoc.length) {
                  parts.push(decodeCp1252Bytes(wordDoc, byteOff, charCount));
                }
              } else {
                var uOff = fcMasked;
                if (uOff < wordDoc.length) {
                  parts.push(decodeUtf16LeBytes(wordDoc, uOff, charCount * 2));
                }
              }
            }
            var pieceText = cleanMsDocExtractedText(parts.join(''));
            if (pieceText) {
              return { ok: true, text: pieceText };
            }
          }
        }
      }
    }

    // Word 6.0 / 95 简单文档兜底（无 Piece Table 时按 fcMin..fcMac 读取）
    var fcMin = wdView.getUint32(0x18, true);
    var fcMac = wdView.getUint32(0x1C, true);
    if (fcMac > fcMin && fcMac <= wordDoc.length) {
      var legacyRaw = decodeCp1252Bytes(wordDoc, fcMin, Math.min(fcMac - fcMin, 2 * 1024 * 1024));
      var legacyText = cleanMsDocExtractedText(legacyRaw);
      if (legacyText) {
        return { ok: true, text: legacyText };
      }
    }

    return { ok: false, error: '导入失败：DOC 文档中未提取到有效正文内容' };
  }

  function decodeBytesSmart(bytes) {
    if (typeof global.TextDecoder === 'function') {
      try {
        var utf8 = new global.TextDecoder('utf-8', { fatal: true }).decode(bytes);
        if (utf8) return utf8;
      } catch (_) {}
      try {
        var gbk = new global.TextDecoder('gb18030').decode(bytes);
        if (gbk) return gbk;
      } catch (_) {}
      try {
        return new global.TextDecoder('utf-8').decode(bytes);
      } catch (_) {}
    }
    return decodeCp1252Bytes(bytes, 0, bytes.length);
  }

  function extractTextFromRtf(rtfText) {
    var src = String(rtfText || '');
    var skipDestinations = {
      fonttbl: true, colortbl: true, stylesheet: true, info: true, pict: true,
      object: true, header: true, footer: true, headerl: true, headerr: true,
      footerl: true, footerr: true, listtable: true, listoverridetable: true,
      revtbl: true, rsidtbl: true, mmathPr: true, generator: true, datafield: true,
      fldinst: true, themedata: true, colorschememapping: true, latentstyles: true
    };
    var stack = [{ uc: 1, skip: false }];
    var out = '';
    var hexRun = [];
    var flushHex = function() {
      if (!hexRun.length) return;
      var arr = new Uint8Array(hexRun);
      hexRun = [];
      if (typeof global.TextDecoder === 'function') {
        try {
          out += new global.TextDecoder('gb18030').decode(arr);
          return;
        } catch (_) {}
      }
      out += decodeCp1252Bytes(arr, 0, arr.length);
    };

    var i = 0;
    while (i < src.length) {
      var ch = src[i];
      var top = stack[stack.length - 1];
      if (ch === '{') {
        flushHex();
        stack.push({ uc: top.uc, skip: top.skip });
        i++;
        continue;
      }
      if (ch === '}') {
        flushHex();
        if (stack.length > 1) stack.pop();
        i++;
        continue;
      }
      if (ch === '\r' || ch === '\n') {
        i++;
        continue;
      }
      if (ch === '\\') {
        i++;
        if (i >= src.length) break;
        var next = src[i];
        if (next === '\\' || next === '{' || next === '}') {
          flushHex();
          if (!top.skip) out += next;
          i++;
          continue;
        }
        if (next === '~') {
          flushHex();
          if (!top.skip) out += ' ';
          i++;
          continue;
        }
        if (next === '*' && i + 1 < src.length) {
          flushHex();
          top.skip = true;
          i++;
          continue;
        }
        if (next === '\'') {
          var hexStr = src.slice(i + 1, i + 3);
          var byteVal = parseInt(hexStr, 16);
          if (!top.skip && Number.isFinite(byteVal)) {
            hexRun.push(byteVal);
          }
          i += 3;
          continue;
        }
        flushHex();
        var wordMatch = /^([a-zA-Z]+)(-?\d+)? ?/.exec(src.slice(i, i + 40));
        if (wordMatch) {
          var word = wordMatch[1];
          var param = wordMatch[2] !== undefined ? parseInt(wordMatch[2], 10) : null;
          i += wordMatch[0].length;
          if (skipDestinations[word]) {
            top.skip = true;
          } else if (word === 'uc' && param !== null) {
            top.uc = Math.max(0, param);
          } else if (word === 'u' && param !== null) {
            var codePoint = param < 0 ? param + 65536 : param;
            if (!top.skip) out += String.fromCharCode(codePoint);
            // 跳过紧随其后的 uc 个替代字符
            var skipChars = top.uc;
            while (skipChars > 0 && i < src.length) {
              if (src[i] === '\\' && src[i + 1] === '\'') {
                i += 4;
              } else {
                i++;
              }
              skipChars--;
            }
          } else if (!top.skip) {
            if (word === 'par' || word === 'line') out += '\n';
            else if (word === 'tab') out += '\t';
            else if (word === 'emdash') out += '—';
            else if (word === 'endash') out += '–';
            else if (word === 'lquote') out += '‘';
            else if (word === 'rquote') out += '’';
            else if (word === 'ldblquote') out += '“';
            else if (word === 'rdblquote') out += '”';
          }
        } else {
          i++;
        }
        continue;
      }
      flushHex();
      if (!top.skip) out += ch;
      i++;
    }
    flushHex();
    return out
      .replace(/\r\n?/g, '\n')
      .replace(/[ \t]+\n/g, '\n')
      .replace(/\n{3,}/g, '\n\n')
      .trim();
  }

  function extractTextFromHtmlDoc(htmlStr) {
    var cleaned = String(htmlStr || '')
      .replace(/<script\b[\s\S]*?<\/script>/gi, '')
      .replace(/<style\b[\s\S]*?<\/style>/gi, '')
      .replace(/<head\b[\s\S]*?<\/head>/gi, '')
      .replace(/<br\s*\/?>/gi, '\n')
      .replace(/<\/(?:p|div|li|h[1-6]|tr|section|article|blockquote)>/gi, '\n')
      .replace(/<\/(?:td|th)>/gi, '\t')
      .replace(/<[^>]+>/g, '');
    return decodeXmlEntities(cleaned)
      .replace(/&nbsp;/gi, ' ')
      .replace(/\r\n?/g, '\n')
      .replace(/[ \t]+\n/g, '\n')
      .replace(/\n{3,}/g, '\n\n')
      .trim();
  }

  async function importWorldBookFromDoc(arrayBuffer, filename) {
    if (!arrayBuffer || (arrayBuffer.byteLength !== undefined && arrayBuffer.byteLength === 0)) {
      return { ok: false, error: '导入失败：DOC 文件为空' };
    }
    var bytes = arrayBuffer instanceof Uint8Array
      ? arrayBuffer
      : new Uint8Array(arrayBuffer);

    // 1) 兼容扩展名为 .doc 但实际内容为 ZIP/.docx 的文档
    if (bytes.length >= 4 && bytes[0] === 0x50 && bytes[1] === 0x4B && bytes[2] === 0x03 && bytes[3] === 0x04) {
      var zipRes = await importWorldBookFromDocx(arrayBuffer, String(filename || '').replace(/\.doc$/i, '.docx'));
      return zipRes;
    }

    var extractedText = '';
    // 2) 标准 Word 97-2003 OLE2 二进制 .doc
    if (bytes.length >= 8 && bytes[0] === 0xD0 && bytes[1] === 0xCF && bytes[2] === 0x11 && bytes[3] === 0xE0) {
      var oleRes = extractTextFromOle2Doc(bytes);
      if (!oleRes.ok) {
        return oleRes;
      }
      extractedText = oleRes.text;
    } else {
      // 3) 兼容常见以 .doc 后缀保存的 RTF 或 HTML 文档
      var headAscii = decodeCp1252Bytes(bytes, 0, Math.min(bytes.length, 512)).trim();
      if (/^\{\\rtf/i.test(headAscii)) {
        extractedText = extractTextFromRtf(decodeCp1252Bytes(bytes, 0, bytes.length));
      } else if (/^<(?:!doctype|html|head|body|meta|\?xml)/i.test(headAscii) || /<html\b/i.test(headAscii)) {
        extractedText = extractTextFromHtmlDoc(decodeBytesSmart(bytes));
      } else {
        return { ok: false, error: '导入失败：无法识别该 .doc 文件格式，请确认文件未损坏' };
      }
    }

    if (!extractedText) {
      return { ok: false, error: '导入失败：DOC 文档中没有可提取的正文内容' };
    }

    var rawFilename = String(filename || '').split(/[\\/]/).pop() || '';
    var bookName = rawFilename.replace(/\.doc$/i, '').trim().slice(0, 80) || '未命名世界书';
    var now = Date.now();
    var entry = normalizeWorldBookEntry({
      id: generateWorldBookEntryId(),
      uid: 0,
      comment: '正文',
      content: extractedText,
      disable: false,
      constant: true,
      key: [],
      order: 100,
      createdAt: now,
      updatedAt: now
    }, 0);
    var created = await createWorldBook({
      id: generateWorldBookId(),
      name: bookName,
      description: '',
      enabled: true,
      entries: [entry],
      extraFields: {}
    });
    return {
      ok: true,
      book: created,
      entryCount: Array.isArray(created.entries) ? created.entries.length : 0
    };
  }

  async function buildAllWorldBooksZipBlob(booksInput) {
    var JSZipCtor = global.JSZip;
    if (typeof JSZipCtor !== 'function') {
      throw new Error('未检测到 ZIP 打包组件');
    }
    var list = Array.isArray(booksInput) ? booksInput : await listWorldBooks();
    var zip = new JSZipCtor();
    var usedLowerNames = {};
    var filenames = [];

    for (var i = 0; i < list.length; i++) {
      var book = list[i];
      if (!book || typeof book !== 'object') continue;
      var baseFilename = buildWorldBookExportFilename(book);
      var stem = baseFilename.replace(/\.json$/i, '') || '世界书';
      var candidate = stem + '.json';
      var suffix = 2;
      while (usedLowerNames[candidate.toLowerCase()]) {
        candidate = stem + ' (' + suffix + ').json';
        suffix++;
      }
      usedLowerNames[candidate.toLowerCase()] = true;
      var jsonStr = buildWorldBookExportJson(book);
      zip.file(candidate, jsonStr);
      filenames.push(candidate);
    }

    var blob = await zip.generateAsync({ type: 'blob' });
    return {
      blob: blob,
      count: filenames.length,
      filenames: filenames
    };
  }

  // ===== 12. 知屿完整备份导出（汇总全部知屿数据，绝不混入或读取其他无关应用数据） =====
  async function buildFullBackupPayload() {
    var results = await Promise.all([
      getProfile(),
      getPersonalization(),
      getAppearance(),
      getGeneralSettings(),
      listPresets(),
      listWorldBooks(),
      listChats(),
      getMemorySettings(),
      listMemories(),
      listMemoryTasks(),
      listDeletedMemorySignatures(),
      getCustomApiConfig(),
      getSummaryApiConfig(),
      getSelectedModel(),
      dbGetConfig(KEYS.DEFAULT_PRESET_ID),
      dbGetConfig(KEYS.PRESET_IDS),
      dbGetConfig(KEYS.PRESETS_INIT),
      dbGetConfig(KEYS.WORLDBOOK_IDS),
      dbGetConfig(KEYS.CHAT_IDS),
      dbGetConfig(KEYS.MEMORY_IDS),
      dbGetConfig(KEYS.SELECTED_MODEL),
      listFavorites(),
      listApiPresets(),
      getAuxApiConfig()
    ]);

    var profile = results[0];
    var personalization = results[1];
    var appearance = results[2];
    var general = results[3];
    var presets = Array.isArray(results[4]) ? results[4] : [];
    var worldbooks = Array.isArray(results[5]) ? results[5] : [];
    var chats = Array.isArray(results[6]) ? results[6] : [];
    var memorySettings = results[7];
    var memories = Array.isArray(results[8]) ? results[8] : [];
    var memoryTasks = Array.isArray(results[9]) ? results[9] : [];
    var deletedSignatures = Array.isArray(results[10]) ? results[10] : [];
    var customApi = results[11];
    var summaryApi = results[12];
    var selectedModel = results[13];
    var rawDefaultPresetId = results[14];
    var rawPresetIds = results[15];
    var rawPresetsInit = results[16];
    var rawWorldbookIds = results[17];
    var rawChatIds = results[18];
    var rawMemoryIds = results[19];
    var rawSelectedModel = results[20];
    var favorites = Array.isArray(results[21]) ? results[21] : [];
    var apiPresets = Array.isArray(results[22]) ? results[22] : [];
    var auxApi = results[23];

    var defaultPreset = presets.find(function(p) { return p && p.isDefault; }) || null;
    var defaultPresetId = String(rawDefaultPresetId || (defaultPreset && defaultPreset.id) || '').trim();

    var globalWorldBookIds = [];
    var enabledGlobalWorldBookIds = [];
    var worldbookEntryCount = 0;
    for (var wi = 0; wi < worldbooks.length; wi++) {
      var wb = worldbooks[wi];
      if (!wb || !wb.id) continue;
      if (Array.isArray(wb.entries)) worldbookEntryCount += wb.entries.length;
      if (wb.globalEnabled === true) {
        globalWorldBookIds.push(wb.id);
        if (wb.enabled !== false) {
          enabledGlobalWorldBookIds.push(wb.id);
        }
      }
    }

    var presetBindings = presets.map(function(p) {
      return {
        presetId: p.id,
        presetName: p.name,
        worldBookIds: normalizeWorldBookIdList(p.worldBookIds)
      };
    });

    var totalMessages = 0;
    var chatBindings = chats.map(function(c) {
      var msgLen = Array.isArray(c.messages) ? c.messages.length : 0;
      totalMessages += msgLen;
      return {
        chatId: c.id,
        chatTitle: c.title,
        presetId: String(c.presetId || '').trim(),
        presetSnapshotWorldBookIds: (c.presetSnapshot && Array.isArray(c.presetSnapshot.worldBookIds))
          ? normalizeWorldBookIdList(c.presetSnapshot.worldBookIds)
          : []
      };
    });

    var nowMs = Date.now();
    return {
      format: 'wanwan-aiw-backup',
      version: 2,
      scope: 'full',
      exportedAt: new Date(nowMs).toISOString(),
      exportedAtMs: nowMs,
      profile: deepClone(profile),
      personalization: deepClone(personalization),
      appearance: deepClone(appearance),
      general: deepClone(general),
      presets: deepClone(presets),
      presetOrder: Array.isArray(rawPresetIds) ? rawPresetIds.slice() : presets.map(function(p) { return p.id; }),
      defaultPresetId: defaultPresetId,
      presetsInitialized: rawPresetsInit === true,
      worldbooks: deepClone(worldbooks),
      worldbookOrder: Array.isArray(rawWorldbookIds) ? rawWorldbookIds.slice() : worldbooks.map(function(w) { return w.id; }),
      worldbookAssociations: {
        globalWorldBookIds: globalWorldBookIds,
        enabledGlobalWorldBookIds: enabledGlobalWorldBookIds,
        presetBindings: presetBindings,
        chatBindings: chatBindings
      },
      chats: deepClone(chats),
      chatOrder: Array.isArray(rawChatIds) ? rawChatIds.slice() : chats.map(function(c) { return c.id; }),
      favorites: deepClone(favorites),
      memory: {
        settings: deepClone(memorySettings),
        memories: deepClone(memories),
        memoryOrder: Array.isArray(rawMemoryIds) ? rawMemoryIds.slice() : memories.map(function(m) { return m.id; }),
        tasks: deepClone(memoryTasks),
        deletedSignatures: deepClone(deletedSignatures)
      },
      apiConfig: {
        customApi: deepClone(customApi),
        summaryApi: deepClone(summaryApi),
        auxApi: deepClone(auxApi),
        selectedModel: String(selectedModel || '').trim(),
        selectedModelDetail: rawSelectedModel && typeof rawSelectedModel === 'object' ? deepClone(rawSelectedModel) : null,
        apiPresets: deepClone(apiPresets)
      },
      counts: {
        chats: chats.length,
        messages: totalMessages,
        favorites: favorites.length,
        memories: memories.length,
        memoryTasks: memoryTasks.length,
        deletedMemorySignatures: deletedSignatures.length,
        presets: presets.length,
        apiPresets: apiPresets.length,
        worldbooks: worldbooks.length,
        worldbookEntries: worldbookEntryCount
      }
    };
  }

  async function buildFullBackupJson() {
    var payload = await buildFullBackupPayload();
    return {
      payload: payload,
      json: JSON.stringify(payload, null, 2)
    };
  }

  // ===== 13. 知屿备份解析、校验、事务快照与双模式导入（合并去重 / 覆盖恢复，严格隔离 aiw_*） =====
  function isPlainObject(val) {
    return !!(val && typeof val === 'object' && !Array.isArray(val));
  }

  function isZhiyuStorageKey(key) {
    return typeof key === 'string' && key.indexOf('aiw_') === 0;
  }

  function parseFullBackupJson(rawText) {
    var text = String(rawText == null ? '' : rawText).trim();
    if (!text) {
      return { ok: false, error: '导入失败：备份文件内容为空' };
    }
    var rawParsed;
    try {
      rawParsed = JSON.parse(text);
    } catch (_) {
      return { ok: false, error: '导入失败：JSON 文件格式无效，请确认选择了正确的备份文件' };
    }
    if (!isPlainObject(rawParsed)) {
      return { ok: false, error: '导入失败：备份文件内容不是有效的 JSON 对象' };
    }

    var safe = stripUnsafeJsonKeys(rawParsed);
    if (safe.format !== 'wanwan-aiw-backup') {
      return { ok: false, error: '导入失败：不支持的文件格式（仅支持知屿备份 wanwan-aiw-backup JSON）' };
    }

    var version = Number(safe.version);
    if (!Number.isInteger(version) || (version !== 1 && version !== 2)) {
      return { ok: false, error: '导入失败：不支持的知屿备份版本（version=' + String(safe.version) + '）' };
    }

    var optionalObjFields = ['profile', 'personalization', 'appearance', 'general', 'worldbookAssociations', 'memory', 'apiConfig'];
    for (var oi = 0; oi < optionalObjFields.length; oi++) {
      var ofName = optionalObjFields[oi];
      if (safe[ofName] !== undefined && safe[ofName] !== null && !isPlainObject(safe[ofName])) {
        return { ok: false, error: '导入失败：备份字段 ' + ofName + ' 格式无效' };
      }
    }

    var optionalArrFields = ['presets', 'worldbooks', 'chats', 'favorites'];
    for (var ai = 0; ai < optionalArrFields.length; ai++) {
      var afName = optionalArrFields[ai];
      if (safe[afName] !== undefined && safe[afName] !== null && !Array.isArray(safe[afName])) {
        return { ok: false, error: '导入失败：备份字段 ' + afName + ' 应为数组格式' };
      }
    }

    var hasAnySection = !!(
      safe.profile !== undefined ||
      safe.personalization !== undefined ||
      safe.appearance !== undefined ||
      safe.general !== undefined ||
      safe.presets !== undefined ||
      safe.worldbooks !== undefined ||
      safe.chats !== undefined ||
      safe.favorites !== undefined ||
      safe.memory !== undefined ||
      safe.apiConfig !== undefined
    );
    if (!hasAnySection) {
      return { ok: false, error: '导入失败：备份文件中未包含任何有效知屿数据' };
    }

    // 校验并规范化 presets
    var presets = [];
    var hasPresetsSection = Array.isArray(safe.presets);
    if (hasPresetsSection) {
      for (var pi = 0; pi < safe.presets.length; pi++) {
        if (!isPlainObject(safe.presets[pi])) {
          return { ok: false, error: '导入失败：第 ' + (pi + 1) + ' 条预设格式无效' };
        }
        presets.push(normalizePreset(safe.presets[pi], safe.presets[pi].id));
      }
    }

    // 校验并规范化 worldbooks
    var worldbooks = [];
    var hasWorldbooksSection = Array.isArray(safe.worldbooks);
    var worldbookEntryCount = 0;
    if (hasWorldbooksSection) {
      for (var wi = 0; wi < safe.worldbooks.length; wi++) {
        var rawWb = safe.worldbooks[wi];
        if (!isPlainObject(rawWb)) {
          return { ok: false, error: '导入失败：第 ' + (wi + 1) + ' 本世界书格式无效' };
        }
        if (rawWb.entries !== undefined && !Array.isArray(rawWb.entries)) {
          return { ok: false, error: '导入失败：第 ' + (wi + 1) + ' 本世界书的词条列表格式无效' };
        }
        if (Array.isArray(rawWb.entries)) {
          for (var wei = 0; wei < rawWb.entries.length; wei++) {
            if (!isPlainObject(rawWb.entries[wei])) {
              return { ok: false, error: '导入失败：第 ' + (wi + 1) + ' 本世界书第 ' + (wei + 1) + ' 条词条格式无效' };
            }
          }
        }
        var normWb = normalizeWorldBookRecord(rawWb, rawWb.id);
        worldbookEntryCount += normWb.entries.length;
        worldbooks.push(normWb);
      }
    }

    // 校验并规范化 worldbookAssociations
    var worldbookAssociations = isPlainObject(safe.worldbookAssociations) ? safe.worldbookAssociations : null;
    if (worldbookAssociations) {
      if (worldbookAssociations.presetBindings !== undefined && !Array.isArray(worldbookAssociations.presetBindings)) {
        return { ok: false, error: '导入失败：worldbookAssociations.presetBindings 格式无效' };
      }
      if (worldbookAssociations.globalWorldBookIds !== undefined && !Array.isArray(worldbookAssociations.globalWorldBookIds)) {
        return { ok: false, error: '导入失败：worldbookAssociations.globalWorldBookIds 格式无效' };
      }
    }

    // 校验并规范化 chats 与 messages
    var chats = [];
    var hasChatsSection = Array.isArray(safe.chats);
    var messagesCount = 0;
    if (hasChatsSection) {
      for (var ci = 0; ci < safe.chats.length; ci++) {
        var rawChat = safe.chats[ci];
        if (!isPlainObject(rawChat)) {
          return { ok: false, error: '导入失败：第 ' + (ci + 1) + ' 个对话格式无效' };
        }
        if (rawChat.messages !== undefined && !Array.isArray(rawChat.messages)) {
          return { ok: false, error: '导入失败：第 ' + (ci + 1) + ' 个对话的消息列表格式无效' };
        }
        if (Array.isArray(rawChat.messages)) {
          for (var mi = 0; mi < rawChat.messages.length; mi++) {
            if (!isPlainObject(rawChat.messages[mi])) {
              return { ok: false, error: '导入失败：第 ' + (ci + 1) + ' 个对话第 ' + (mi + 1) + ' 条消息格式无效' };
            }
          }
        }
        var normChat = normalizeChatRecord(rawChat, rawChat.id);
        messagesCount += normChat.messages.length;
        chats.push(normChat);
      }
    }

    // 校验并规范化 favorites
    var favorites = [];
    var hasFavoritesSection = Array.isArray(safe.favorites);
    if (hasFavoritesSection) {
      for (var fvi = 0; fvi < safe.favorites.length; fvi++) {
        if (!isPlainObject(safe.favorites[fvi])) {
          return { ok: false, error: '导入失败：第 ' + (fvi + 1) + ' 条收藏记录格式无效' };
        }
        var normFav = normalizeFavoriteRecord(safe.favorites[fvi]);
        if (normFav.content.trim()) {
          favorites.push(normFav);
        }
      }
    }

    // 校验并规范化 memory
    var hasMemorySection = isPlainObject(safe.memory);
    var memoryData = {
      settings: null,
      memories: [],
      memoryOrder: [],
      tasks: [],
      deletedSignatures: []
    };
    if (hasMemorySection) {
      var rawMemObj = safe.memory;
      if (rawMemObj.settings !== undefined && rawMemObj.settings !== null && !isPlainObject(rawMemObj.settings)) {
        return { ok: false, error: '导入失败：memory.settings 格式无效' };
      }
      if (rawMemObj.memories !== undefined && rawMemObj.memories !== null && !Array.isArray(rawMemObj.memories)) {
        return { ok: false, error: '导入失败：memory.memories 应为数组格式' };
      }
      if (rawMemObj.tasks !== undefined && rawMemObj.tasks !== null && !Array.isArray(rawMemObj.tasks)) {
        return { ok: false, error: '导入失败：memory.tasks 应为数组格式' };
      }
      if (rawMemObj.deletedSignatures !== undefined && rawMemObj.deletedSignatures !== null && !Array.isArray(rawMemObj.deletedSignatures)) {
        return { ok: false, error: '导入失败：memory.deletedSignatures 应为数组格式' };
      }
      if (Array.isArray(rawMemObj.memories)) {
        for (var mri = 0; mri < rawMemObj.memories.length; mri++) {
          if (!isPlainObject(rawMemObj.memories[mri])) {
            return { ok: false, error: '导入失败：第 ' + (mri + 1) + ' 条记忆格式无效' };
          }
          var normMem = normalizeMemoryRecord(rawMemObj.memories[mri], rawMemObj.memories[mri].id);
          if (normMem.content) {
            memoryData.memories.push(normMem);
          }
        }
      }
      if (Array.isArray(rawMemObj.tasks)) {
        for (var ti = 0; ti < rawMemObj.tasks.length; ti++) {
          if (!isPlainObject(rawMemObj.tasks[ti])) {
            return { ok: false, error: '导入失败：第 ' + (ti + 1) + ' 条记忆任务格式无效' };
          }
          memoryData.tasks.push(normalizeMemoryTaskRecord(rawMemObj.tasks[ti]));
        }
      }
      if (Array.isArray(rawMemObj.deletedSignatures)) {
        for (var dsi = 0; dsi < rawMemObj.deletedSignatures.length; dsi++) {
          var ds = rawMemObj.deletedSignatures[dsi];
          if (isPlainObject(ds) && ds.norm) {
            memoryData.deletedSignatures.push({
              norm: String(ds.norm),
              content: String(ds.content || '').slice(0, 120),
              sourceChatId: String(ds.sourceChatId || ''),
              deletedAt: Number(ds.deletedAt) || Date.now()
            });
          }
        }
      }
      if (Array.isArray(rawMemObj.memoryOrder)) {
        memoryData.memoryOrder = rawMemObj.memoryOrder.filter(Boolean).map(String);
      }
      if (isPlainObject(rawMemObj.settings)) {
        memoryData.settings = rawMemObj.settings;
      }
    }

    // 校验并规范化 apiConfig
    var hasApiSection = isPlainObject(safe.apiConfig);
    var apiData = {
      customApi: null,
      summaryApi: null,
      auxApi: null,
      selectedModel: '',
      apiPresets: [],
      hasApiPresetsSection: false
    };
    if (hasApiSection) {
      var rawApi = safe.apiConfig;
      if (rawApi.customApi !== undefined && rawApi.customApi !== null) {
        if (!isPlainObject(rawApi.customApi)) {
          return { ok: false, error: '导入失败：apiConfig.customApi 格式无效' };
        }
        var ca = rawApi.customApi;
        apiData.customApi = {
          baseUrl: normalizeBaseUrl(ca.baseUrl || ca.url || ''),
          apiKey: String(ca.apiKey || ca.key || '').trim(),
          model: String(ca.model || '').trim(),
          fetchedModels: Array.isArray(ca.fetchedModels) ? ca.fetchedModels.filter(Boolean).map(String) : [],
          temperature: normalizeTemperature(ca.temperature, 0.7),
          updatedAt: Number(ca.updatedAt) || 0
        };
        apiData.customApi.complete = isCustomApiComplete(apiData.customApi);
      }
      if (rawApi.summaryApi !== undefined && rawApi.summaryApi !== null) {
        if (!isPlainObject(rawApi.summaryApi)) {
          return { ok: false, error: '导入失败：apiConfig.summaryApi 格式无效' };
        }
        var sa = rawApi.summaryApi;
        apiData.summaryApi = {
          baseUrl: normalizeBaseUrl(sa.baseUrl || sa.url || ''),
          apiKey: String(sa.apiKey || sa.key || '').trim(),
          model: String(sa.model || '').trim(),
          temperature: normalizeTemperature(sa.temperature, 0.1),
          updatedAt: Number(sa.updatedAt) || 0
        };
        apiData.summaryApi.complete = isSummaryApiComplete(apiData.summaryApi);
      }
      if (rawApi.auxApi !== undefined && rawApi.auxApi !== null) {
        if (!isPlainObject(rawApi.auxApi)) {
          return { ok: false, error: '导入失败：apiConfig.auxApi 格式无效' };
        }
        apiData.auxApi = normalizeAuxApiConfig(rawApi.auxApi);
      }
      if (rawApi.selectedModel != null) {
        apiData.selectedModel = String(rawApi.selectedModel).trim();
      } else if (isPlainObject(rawApi.selectedModelDetail) && rawApi.selectedModelDetail.model != null) {
        apiData.selectedModel = String(rawApi.selectedModelDetail.model).trim();
      }
      if (rawApi.apiPresets !== undefined && rawApi.apiPresets !== null) {
        if (!Array.isArray(rawApi.apiPresets)) {
          return { ok: false, error: '导入失败：apiConfig.apiPresets 应为数组格式' };
        }
        apiData.hasApiPresetsSection = true;
        for (var apiIdx = 0; apiIdx < rawApi.apiPresets.length; apiIdx++) {
          var rawAp = rawApi.apiPresets[apiIdx];
          if (!isPlainObject(rawAp)) {
            return { ok: false, error: '导入失败：第 ' + (apiIdx + 1) + ' 条 API 预设格式无效' };
          }
          var normAp = normalizeApiPresetRecord(rawAp, rawAp.id);
          if (!normAp.name && (normAp.baseUrl || normAp.apiKey || normAp.model)) {
            normAp.name = '导入 API 预设 ' + (apiIdx + 1);
          }
          if (normAp.name) {
            apiData.apiPresets.push(normAp);
          }
        }
      }
    }

    // 校验并规范化基础配置（profile / personalization / appearance / general）
    var profile = isPlainObject(safe.profile) ? {
      name: String(safe.profile.name || '我').trim() || '我',
      avatar: String(safe.profile.avatar || 'img/ava-00.jpg'),
      bio: safe.profile.bio != null ? String(safe.profile.bio) : '',
      updatedAt: Number(safe.profile.updatedAt) || 0
    } : null;

    var personalization = isPlainObject(safe.personalization) ? {
      enabled: typeof safe.personalization.enabled === 'boolean' ? safe.personalization.enabled : true,
      customInstructions: safe.personalization.customInstructions != null ? String(safe.personalization.customInstructions) : '',
      tone: safe.personalization.tone != null ? String(safe.personalization.tone) : '温和自然',
      detailLevel: safe.personalization.detailLevel != null ? String(safe.personalization.detailLevel) : '适中',
      userPreferences: safe.personalization.userPreferences != null ? String(safe.personalization.userPreferences) : '',
      updatedAt: Number(safe.personalization.updatedAt) || 0
    } : null;

    var appearance = null;
    if (isPlainObject(safe.appearance)) {
      var modeVal = String(safe.appearance.mode || 'system');
      if (['system', 'light', 'dark'].indexOf(modeVal) === -1) modeVal = 'system';
      var accentVal = String(safe.appearance.accent || 'pink');
      if (!ACCENT_PRESETS.some(function(a) { return a.id === accentVal; })) accentVal = 'pink';
      appearance = {
        mode: modeVal,
        accent: accentVal,
        updatedAt: Number(safe.appearance.updatedAt) || 0
      };
    }

    var general = isPlainObject(safe.general) ? {
      enterToSend: typeof safe.general.enterToSend === 'boolean' ? safe.general.enterToSend : true,
      autoUseDefaultPreset: typeof safe.general.autoUseDefaultPreset === 'boolean' ? safe.general.autoUseDefaultPreset : true,
      showCharCount: typeof safe.general.showCharCount === 'boolean' ? safe.general.showCharCount : true,
      updatedAt: Number(safe.general.updatedAt) || 0
    } : null;

    var isLegacyBackup = version === 1 && !hasChatsSection && !hasWorldbooksSection && !hasMemorySection && !hasApiSection && !hasFavoritesSection;

    return {
      ok: true,
      version: version,
      isLegacyBackup: isLegacyBackup,
      exportedAt: safe.exportedAt ? String(safe.exportedAt) : '',
      summary: {
        version: version,
        isLegacyBackup: isLegacyBackup,
        exportedAt: safe.exportedAt ? String(safe.exportedAt) : '',
        chatsCount: chats.length,
        messagesCount: messagesCount,
        favoritesCount: favorites.length,
        memoriesCount: memoryData.memories.length,
        memoryTasksCount: memoryData.tasks.length,
        presetsCount: presets.length,
        apiPresetsCount: apiData.apiPresets.length,
        worldbooksCount: worldbooks.length,
        worldbookEntriesCount: worldbookEntryCount,
        hasProfile: !!profile,
        hasPersonalization: !!personalization,
        hasAppearance: !!appearance,
        hasGeneral: !!general,
        hasApiConfig: !!(apiData.customApi || apiData.summaryApi || apiData.auxApi || apiData.selectedModel || apiData.apiPresets.length)
      },
      data: {
        profile: profile,
        personalization: personalization,
        appearance: appearance,
        general: general,
        presets: presets,
        hasPresetsSection: hasPresetsSection,
        presetOrder: Array.isArray(safe.presetOrder) ? safe.presetOrder.filter(Boolean).map(String) : presets.map(function(p) { return p.id; }),
        defaultPresetId: safe.defaultPresetId ? String(safe.defaultPresetId).trim() : '',
        worldbooks: worldbooks,
        hasWorldbooksSection: hasWorldbooksSection,
        worldbookOrder: Array.isArray(safe.worldbookOrder) ? safe.worldbookOrder.filter(Boolean).map(String) : worldbooks.map(function(w) { return w.id; }),
        worldbookAssociations: worldbookAssociations,
        chats: chats,
        hasChatsSection: hasChatsSection,
        chatOrder: Array.isArray(safe.chatOrder) ? safe.chatOrder.filter(Boolean).map(String) : chats.map(function(c) { return c.id; }),
        favorites: favorites,
        hasFavoritesSection: hasFavoritesSection,
        memory: memoryData,
        hasMemorySection: hasMemorySection,
        apiConfig: apiData,
        hasApiSection: hasApiSection
      }
    };
  }

  async function collectAllZhiyuConfigKeys() {
    var keySet = {};
    var fixedKeys = [
      KEYS.PROFILE,
      KEYS.PERSONALIZATION,
      KEYS.APPEARANCE,
      KEYS.GENERAL,
      KEYS.PRESET_IDS,
      KEYS.PRESETS_INIT,
      KEYS.DEFAULT_PRESET_ID,
      KEYS.API_CONFIG,
      KEYS.SUMMARY_API_CONFIG,
      KEYS.AUX_API_CONFIG,
      KEYS.API_PRESETS,
      KEYS.SELECTED_MODEL,
      KEYS.CHAT_IDS,
      KEYS.MEMORY_SETTINGS,
      KEYS.MEMORY_IDS,
      KEYS.MEMORY_TASKS,
      KEYS.DELETED_MEMORY_SIGS,
      KEYS.WORLDBOOK_IDS,
      KEYS.FAVORITES
    ];
    for (var fi = 0; fi < fixedKeys.length; fi++) {
      keySet[fixedKeys[fi]] = true;
    }

    var idMapPrefixes = [
      { indexKey: KEYS.PRESET_IDS, prefix: KEYS.PRESET_PREFIX },
      { indexKey: KEYS.WORLDBOOK_IDS, prefix: KEYS.WORLDBOOK_PREFIX },
      { indexKey: KEYS.CHAT_IDS, prefix: KEYS.CHAT_PREFIX },
      { indexKey: KEYS.MEMORY_IDS, prefix: KEYS.MEMORY_PREFIX }
    ];
    for (var pi = 0; pi < idMapPrefixes.length; pi++) {
      var list = await dbGetConfig(idMapPrefixes[pi].indexKey);
      if (Array.isArray(list)) {
        for (var li = 0; li < list.length; li++) {
          if (list[li]) keySet[idMapPrefixes[pi].prefix + String(list[li])] = true;
        }
      }
    }

    var cache = readLocalCache();
    var cacheKeys = Object.keys(cache);
    for (var ci = 0; ci < cacheKeys.length; ci++) {
      if (isZhiyuStorageKey(cacheKeys[ci])) {
        keySet[cacheKeys[ci]] = true;
      }
    }

    var dbRef = await waitForConfigDB(600);
    if (dbRef && dbRef.config && typeof dbRef.config.toArray === 'function') {
      try {
        var op = function() { return dbRef.config.toArray(); };
        var rows = typeof global.runWanWanDBRead === 'function'
          ? await global.runWanWanDBRead(op)
          : await op();
        if (Array.isArray(rows)) {
          for (var ri = 0; ri < rows.length; ri++) {
            if (rows[ri] && isZhiyuStorageKey(rows[ri].key)) {
              keySet[rows[ri].key] = true;
            }
          }
        }
      } catch (_) {}
    }

    return Object.keys(keySet);
  }

  async function snapshotAllWorkspaceKeys() {
    var keys = await collectAllZhiyuConfigKeys();
    var entries = {};
    for (var i = 0; i < keys.length; i++) {
      var k = keys[i];
      var val = await dbGetConfig(k);
      if (val !== undefined) {
        entries[k] = deepClone(val);
      }
    }
    var rawLocalCache = null;
    try {
      if (global.localStorage) {
        rawLocalCache = global.localStorage.getItem(CACHE_STORAGE_KEY);
      }
    } catch (_) {}
    return {
      entries: entries,
      rawLocalCache: rawLocalCache
    };
  }

  async function clearAllZhiyuWorkspaceKeys() {
    var keys = await collectAllZhiyuConfigKeys();
    for (var i = 0; i < keys.length; i++) {
      await dbDeleteConfig(keys[i]);
    }
    try {
      if (global.localStorage) {
        global.localStorage.removeItem(CACHE_STORAGE_KEY);
      }
    } catch (_) {}
  }

  async function restoreWorkspaceSnapshot(snapshot) {
    if (!snapshot || typeof snapshot !== 'object') return;
    await clearAllZhiyuWorkspaceKeys();
    var entries = snapshot.entries || {};
    var keys = Object.keys(entries);
    for (var i = 0; i < keys.length; i++) {
      var k = keys[i];
      if (!isZhiyuStorageKey(k)) continue;
      await dbPutConfig(k, entries[k]);
    }
    try {
      if (global.localStorage) {
        if (snapshot.rawLocalCache === null || snapshot.rawLocalCache === undefined) {
          global.localStorage.removeItem(CACHE_STORAGE_KEY);
        } else {
          global.localStorage.setItem(CACHE_STORAGE_KEY, snapshot.rawLocalCache);
        }
      }
    } catch (_) {}
  }

  function buildWorldBookSignature(wb) {
    var entries = Array.isArray(wb && wb.entries) ? wb.entries : [];
    var parts = entries.map(function(e) {
      return [
        String(e.comment || '').trim(),
        String(e.content || '').trim(),
        e.constant ? '1' : '0',
        e.disable ? '1' : '0',
        normalizeWorldBookKeywords(e.key).join(',')
      ].join('|');
    });
    return String((wb && wb.name) || '').trim() + '::' + parts.join(';;');
  }

  function buildPresetSignature(p) {
    return [
      String((p && p.name) || '').trim(),
      String((p && p.systemPrompt) || '').trim(),
      String((p && p.replyStyle) || '').trim(),
      String((p && p.detailLevel) || '').trim()
    ].join('\u0000');
  }

  function buildChatFingerprint(c) {
    var msgs = Array.isArray(c && c.messages) ? c.messages : [];
    var first = msgs[0] ? (String(msgs[0].role || '') + ':' + String(msgs[0].content || '').slice(0, 80)) : '';
    return String((c && c.title) || '').trim() + '|' + String((c && c.createdAt) || 0) + '|' + first;
  }

  function buildMemoryDedupKey(m) {
    return [
      String((m && m.category) || '备忘'),
      String((m && m.scope) || 'user'),
      normalizeDeletedSignatureText(m && m.content)
    ].join('|');
  }

  function collectExtraPresetBindingsMap(associations) {
    var map = {};
    if (!associations || !Array.isArray(associations.presetBindings)) return map;
    for (var i = 0; i < associations.presetBindings.length; i++) {
      var item = associations.presetBindings[i];
      if (!item || !item.presetId) continue;
      map[String(item.presetId)] = normalizeWorldBookIdList(item.worldBookIds);
    }
    return map;
  }

  function remapIdList(ids, idMap, validSet) {
    var list = Array.isArray(ids) ? ids : [];
    var seen = {};
    var out = [];
    for (var i = 0; i < list.length; i++) {
      var raw = String(list[i] || '').trim();
      if (!raw) continue;
      var mapped = (idMap && idMap[raw]) ? idMap[raw] : raw;
      if (validSet && !validSet[mapped]) continue;
      if (seen[mapped]) continue;
      seen[mapped] = true;
      out.push(mapped);
    }
    return out;
  }

  function mergeWorldBookEntriesDedup(existingEntries, incomingEntries) {
    var result = Array.isArray(existingEntries) ? existingEntries.map(function(e, i) { return normalizeWorldBookEntry(e, i); }) : [];
    var byId = {};
    var bySig = {};
    var usedIds = {};
    for (var i = 0; i < result.length; i++) {
      var ex = result[i];
      byId[ex.id] = i;
      usedIds[ex.id] = true;
      bySig[String(ex.comment || '').trim() + '\n' + String(ex.content || '').trim()] = i;
    }

    var added = 0;
    var src = Array.isArray(incomingEntries) ? incomingEntries : [];
    for (var j = 0; j < src.length; j++) {
      var inc = normalizeWorldBookEntry(src[j], j);
      var sig = String(inc.comment || '').trim() + '\n' + String(inc.content || '').trim();
      if (byId[inc.id] !== undefined || bySig[sig] !== undefined) {
        continue;
      }
      if (usedIds[inc.id]) inc.id = generateWorldBookEntryId();
      usedIds[inc.id] = true;
      inc.uid = getNextWorldBookEntryUid(result);
      result.push(inc);
      byId[inc.id] = result.length - 1;
      bySig[sig] = result.length - 1;
      added++;
    }
    return { entries: result, added: added };
  }

  function mergeChatRecordsDedup(existingChat, incomingChat, remappedPresetId, remappedSnapshot) {
    var mergedMsgs = Array.isArray(existingChat.messages) ? existingChat.messages.map(normalizeChatMessage) : [];
    var msgIdSet = {};
    var msgSigSet = {};
    for (var i = 0; i < mergedMsgs.length; i++) {
      var em = mergedMsgs[i];
      msgIdSet[em.id] = true;
      msgSigSet[em.role + '|' + em.createdAt + '|' + em.content] = true;
    }

    var addedMessages = 0;
    var incMsgs = Array.isArray(incomingChat.messages) ? incomingChat.messages : [];
    for (var j = 0; j < incMsgs.length; j++) {
      var im = normalizeChatMessage(incMsgs[j]);
      var sig = im.role + '|' + im.createdAt + '|' + im.content;
      if (msgIdSet[im.id] || msgSigSet[sig]) continue;
      mergedMsgs.push(im);
      msgIdSet[im.id] = true;
      msgSigSet[sig] = true;
      addedMessages++;
    }

    mergedMsgs.sort(function(a, b) {
      return (Number(a.createdAt) || 0) - (Number(b.createdAt) || 0);
    });

    // 合并分段摘要并去重
    var mergedSegments = Array.isArray(existingChat.summarySegments) ? existingChat.summarySegments.slice() : [];
    var segKeySet = {};
    for (var si = 0; si < mergedSegments.length; si++) {
      var es = mergedSegments[si];
      segKeySet[es.id] = true;
      segKeySet[es.startMessageIndex + ':' + es.endMessageIndex + ':' + es.content] = true;
    }
    var incSegments = Array.isArray(incomingChat.summarySegments) ? incomingChat.summarySegments : [];
    for (var sj = 0; sj < incSegments.length; sj++) {
      var iseg = incSegments[sj];
      var sKey = iseg.startMessageIndex + ':' + iseg.endMessageIndex + ':' + iseg.content;
      if (segKeySet[iseg.id] || segKeySet[sKey]) continue;
      mergedSegments.push(iseg);
      segKeySet[iseg.id] = true;
      segKeySet[sKey] = true;
    }

    var useIncomingSummary = (!existingChat.summary && incomingChat.summary) ||
      (incomingChat.summary && (incomingChat.summaryUpdatedAt || 0) > (existingChat.summaryUpdatedAt || 0));

    var updated = normalizeChatRecord(Object.assign({}, existingChat, {
      pinned: !!(existingChat.pinned || incomingChat.pinned),
      messages: mergedMsgs,
      model: existingChat.model || incomingChat.model || '',
      presetId: existingChat.presetId || remappedPresetId || '',
      presetSnapshot: existingChat.presetSnapshot || remappedSnapshot || null,
      summary: useIncomingSummary ? incomingChat.summary : existingChat.summary,
      summaryLegacyBase: existingChat.summaryLegacyBase || incomingChat.summaryLegacyBase || '',
      summarySegments: mergedSegments,
      summaryUpToCount: Math.max(Number(existingChat.summaryUpToCount) || 0, Number(incomingChat.summaryUpToCount) || 0),
      summaryUpdatedAt: Math.max(Number(existingChat.summaryUpdatedAt) || 0, Number(incomingChat.summaryUpdatedAt) || 0),
      lastMemoryMessageId: existingChat.lastMemoryMessageId || incomingChat.lastMemoryMessageId || '',
      updatedAt: Math.max(Number(existingChat.updatedAt) || 0, Number(incomingChat.updatedAt) || 0)
    }), existingChat.id);

    return { chat: updated, addedMessages: addedMessages };
  }

  function mergeMemoryRecordsDedup(existingMem, incomingMem, chatIdMap) {
    var existingSources = Array.isArray(existingMem.sourceChats) ? existingMem.sourceChats.slice() : [];
    var sourceSeen = {};
    for (var si = 0; si < existingSources.length; si++) {
      var sk = existingSources[si].chatId || ('title:' + existingSources[si].chatTitle);
      if (sk) sourceSeen[sk] = true;
    }
    var incSources = Array.isArray(incomingMem.sourceChats) ? incomingMem.sourceChats : [];
    for (var sj = 0; sj < incSources.length; sj++) {
      var isrc = incSources[sj];
      var mappedCid = (chatIdMap && chatIdMap[isrc.chatId]) ? chatIdMap[isrc.chatId] : isrc.chatId;
      var k = mappedCid || ('title:' + isrc.chatTitle);
      if (!k || sourceSeen[k]) continue;
      sourceSeen[k] = true;
      existingSources.push({
        chatId: mappedCid,
        chatTitle: isrc.chatTitle,
        mentionedAt: isrc.mentionedAt
      });
    }

    var entityList = (existingMem.entities || []).concat(incomingMem.entities || []);
    var historyList = (existingMem.history || []).slice();
    var histSeen = {};
    for (var hi = 0; hi < historyList.length; hi++) {
      histSeen[historyList[hi].content + '|' + historyList[hi].updatedAt] = true;
    }
    var incHist = incomingMem.history || [];
    for (var hj = 0; hj < incHist.length; hj++) {
      var hk = incHist[hj].content + '|' + incHist[hj].updatedAt;
      if (!histSeen[hk]) {
        histSeen[hk] = true;
        historyList.push(incHist[hj]);
      }
    }

    var preferIncoming = (incomingMem.updatedAt || 0) > (existingMem.updatedAt || 0);
    return normalizeMemoryRecord(Object.assign({}, existingMem, {
      sourceChats: existingSources,
      entities: entityList,
      history: historyList,
      mentionCount: Math.max(Number(existingMem.mentionCount) || 1, Number(incomingMem.mentionCount) || 1),
      independentMentionCount: Math.max(Number(existingMem.independentMentionCount) || 1, Number(incomingMem.independentMentionCount) || 1),
      usageCount: Math.max(Number(existingMem.usageCount) || 0, Number(incomingMem.usageCount) || 0),
      lastUsedAt: Math.max(Number(existingMem.lastUsedAt) || 0, Number(incomingMem.lastUsedAt) || 0),
      importance: preferIncoming ? incomingMem.importance : existingMem.importance,
      updatedAt: Math.max(Number(existingMem.updatedAt) || 0, Number(incomingMem.updatedAt) || 0)
    }), existingMem.id);
  }

  async function importBackupFromJson(rawText, options) {
    var opts = options && typeof options === 'object' ? options : {};
    var mode = opts.mode === 'overwrite' ? 'overwrite' : 'merge';

    // 1) 导入前先完整解析与校验；失败时直接返回，绝不修改任何现有数据
    var parsed = parseFullBackupJson(rawText);
    if (!parsed.ok) {
      return parsed;
    }

    // 2) 创建知屿数据事务快照，任何写入失败都会自动回滚，绝不影响弯弯机其他应用数据
    var snapshot = await snapshotAllWorkspaceKeys();
    var data = parsed.data;

    try {
      if (mode === 'overwrite') {
        await clearAllZhiyuWorkspaceKeys();

        // 基础配置
        if (data.profile) await dbPutConfig(KEYS.PROFILE, data.profile);
        if (data.personalization) await dbPutConfig(KEYS.PERSONALIZATION, data.personalization);
        if (data.appearance) await dbPutConfig(KEYS.APPEARANCE, data.appearance);
        if (data.general) await dbPutConfig(KEYS.GENERAL, data.general);

        // 世界书（含全局开关与关联）
        var validWbSet = {};
        var wbIds = [];
        var wbById = {};
        for (var wi = 0; wi < data.worldbooks.length; wi++) {
          var wb = normalizeWorldBookRecord(data.worldbooks[wi], data.worldbooks[wi].id);
          if (wbById[wb.id]) continue;
          wbById[wb.id] = wb;
          validWbSet[wb.id] = true;
          wbIds.push(wb.id);
        }
        if (data.worldbookAssociations && Array.isArray(data.worldbookAssociations.globalWorldBookIds)) {
          for (var gi = 0; gi < data.worldbookAssociations.globalWorldBookIds.length; gi++) {
            var gid = String(data.worldbookAssociations.globalWorldBookIds[gi] || '').trim();
            if (wbById[gid]) wbById[gid].globalEnabled = true;
          }
        }
        var orderedWbIds = [];
        var seenWbOrder = {};
        for (var woi = 0; woi < data.worldbookOrder.length; woi++) {
          var woid = data.worldbookOrder[woi];
          if (wbById[woid] && !seenWbOrder[woid]) {
            seenWbOrder[woid] = true;
            orderedWbIds.push(woid);
          }
        }
        for (var wbi = 0; wbi < wbIds.length; wbi++) {
          if (!seenWbOrder[wbIds[wbi]]) orderedWbIds.push(wbIds[wbi]);
          await dbPutConfig(KEYS.WORLDBOOK_PREFIX + wbIds[wbi], wbById[wbIds[wbi]]);
        }
        await dbPutConfig(KEYS.WORLDBOOK_IDS, orderedWbIds);

        // 预设与世界书关联
        var extraBindings = collectExtraPresetBindingsMap(data.worldbookAssociations);
        var presetById = {};
        var presetIds = [];
        var resolvedDefaultPresetId = data.defaultPresetId || '';
        for (var pi = 0; pi < data.presets.length; pi++) {
          var p = normalizePreset(data.presets[pi], data.presets[pi].id);
          var combinedWbIds = normalizeWorldBookIdList((p.worldBookIds || []).concat(extraBindings[p.id] || []));
          p.worldBookIds = combinedWbIds.filter(function(id) { return !!validWbSet[id]; });
          if (presetById[p.id]) continue;
          presetById[p.id] = p;
          presetIds.push(p.id);
          if (!resolvedDefaultPresetId && p.isDefault) resolvedDefaultPresetId = p.id;
        }
        if (resolvedDefaultPresetId && !presetById[resolvedDefaultPresetId]) {
          resolvedDefaultPresetId = presetIds[0] || '';
        }
        var orderedPresetIds = [];
        var seenPOrder = {};
        for (var poi = 0; poi < data.presetOrder.length; poi++) {
          var poid = data.presetOrder[poi];
          if (presetById[poid] && !seenPOrder[poid]) {
            seenPOrder[poid] = true;
            orderedPresetIds.push(poid);
          }
        }
        for (var pbi = 0; pbi < presetIds.length; pbi++) {
          var pid = presetIds[pbi];
          if (!seenPOrder[pid]) orderedPresetIds.push(pid);
          presetById[pid].isDefault = pid === resolvedDefaultPresetId;
          await dbPutConfig(KEYS.PRESET_PREFIX + pid, presetById[pid]);
        }
        await dbPutConfig(KEYS.PRESET_IDS, orderedPresetIds);
        await dbPutConfig(KEYS.DEFAULT_PRESET_ID, resolvedDefaultPresetId);
        await dbPutConfig(KEYS.PRESETS_INIT, true);

        // 接口与模型配置（优先写入，以便后续 sanitizeMemorySettings 正确校验 summaryModelMode）
        if (data.apiConfig.customApi) {
          await dbPutConfig(KEYS.API_CONFIG, data.apiConfig.customApi);
        }
        if (data.apiConfig.summaryApi) {
          await dbPutConfig(KEYS.SUMMARY_API_CONFIG, data.apiConfig.summaryApi);
        }
        if (data.apiConfig.auxApi) {
          await dbPutConfig(KEYS.AUX_API_CONFIG, data.apiConfig.auxApi);
        }
        if (data.apiConfig.selectedModel) {
          await dbPutConfig(KEYS.SELECTED_MODEL, {
            model: data.apiConfig.selectedModel,
            updatedAt: Date.now()
          });
        }
        var restoredApiPresets = [];
        if (data.apiConfig.hasApiPresetsSection || (data.apiConfig.apiPresets && data.apiConfig.apiPresets.length)) {
          var apOverwriteSeen = {};
          for (var apiOi = 0; apiOi < data.apiConfig.apiPresets.length; apiOi++) {
            var apItem = normalizeApiPresetRecord(data.apiConfig.apiPresets[apiOi], data.apiConfig.apiPresets[apiOi].id);
            if (!apItem.name || apOverwriteSeen[apItem.id]) continue;
            apOverwriteSeen[apItem.id] = true;
            restoredApiPresets.push(apItem);
          }
          await dbPutConfig(KEYS.API_PRESETS, restoredApiPresets);
        }

        // 记忆相关数据
        if (data.memory.settings) {
          var summaryComplete = !!(data.apiConfig.summaryApi && data.apiConfig.summaryApi.complete);
          var cleanMemSettings = sanitizeMemorySettings(data.memory.settings, DEFAULT_MEMORY_SETTINGS, {
            summaryApiComplete: summaryComplete
          });
          await dbPutConfig(KEYS.MEMORY_SETTINGS, cleanMemSettings);
        }
        var memById = {};
        var memIds = [];
        for (var mi = 0; mi < data.memory.memories.length; mi++) {
          var mem = normalizeMemoryRecord(data.memory.memories[mi], data.memory.memories[mi].id);
          if (!mem.content || memById[mem.id]) continue;
          memById[mem.id] = mem;
          memIds.push(mem.id);
        }
        var orderedMemIds = [];
        var seenMOrder = {};
        for (var moi = 0; moi < data.memory.memoryOrder.length; moi++) {
          var moid = data.memory.memoryOrder[moi];
          if (memById[moid] && !seenMOrder[moid]) {
            seenMOrder[moid] = true;
            orderedMemIds.push(moid);
          }
        }
        for (var mbi = 0; mbi < memIds.length; mbi++) {
          if (!seenMOrder[memIds[mbi]]) orderedMemIds.push(memIds[mbi]);
          await dbPutConfig(KEYS.MEMORY_PREFIX + memIds[mbi], memById[memIds[mbi]]);
        }
        await dbPutConfig(KEYS.MEMORY_IDS, orderedMemIds);
        await dbPutConfig(KEYS.MEMORY_TASKS, data.memory.tasks.slice(0, 40));
        await dbPutConfig(KEYS.DELETED_MEMORY_SIGS, data.memory.deletedSignatures.slice(0, 100));

        // 对话会话与消息记录
        var chatById = {};
        var chatIds = [];
        var restoredMsgCount = 0;
        for (var ci = 0; ci < data.chats.length; ci++) {
          var chat = normalizeChatRecord(data.chats[ci], data.chats[ci].id);
          if (chat.presetSnapshot && Array.isArray(chat.presetSnapshot.worldBookIds)) {
            chat.presetSnapshot.worldBookIds = chat.presetSnapshot.worldBookIds.filter(function(id) {
              return !!validWbSet[id];
            });
          }
          if (chatById[chat.id]) continue;
          chatById[chat.id] = chat;
          chatIds.push(chat.id);
          restoredMsgCount += chat.messages.length;
        }
        var orderedChatIds = [];
        var seenCOrder = {};
        for (var coi = 0; coi < data.chatOrder.length; coi++) {
          var coid = data.chatOrder[coi];
          if (chatById[coid] && !seenCOrder[coid]) {
            seenCOrder[coid] = true;
            orderedChatIds.push(coid);
          }
        }
        for (var cbi = 0; cbi < chatIds.length; cbi++) {
          if (!seenCOrder[chatIds[cbi]]) orderedChatIds.push(chatIds[cbi]);
          await dbPutConfig(KEYS.CHAT_PREFIX + chatIds[cbi], chatById[chatIds[cbi]]);
        }
        await dbPutConfig(KEYS.CHAT_IDS, orderedChatIds);

        // 收藏消息列表
        var favSeen = {};
        var restoredFavorites = [];
        for (var fvi = 0; fvi < data.favorites.length; fvi++) {
          var favItem = normalizeFavoriteRecord(data.favorites[fvi]);
          if (!favItem.content.trim()) continue;
          var fk = buildFavoriteLookupKey(favItem.chatId, favItem.messageId, favItem.role, favItem.content);
          if (favSeen[fk]) continue;
          favSeen[fk] = true;
          restoredFavorites.push(favItem);
        }
        restoredFavorites.sort(function(a, b) { return (b.createdAt || 0) - (a.createdAt || 0); });
        if (restoredFavorites.length > 0 || data.hasFavoritesSection) {
          await saveFavoritesList(restoredFavorites);
        }

        return {
          ok: true,
          mode: 'overwrite',
          version: parsed.version,
          isLegacyBackup: parsed.isLegacyBackup,
          stats: {
            chatsAdded: chatIds.length,
            chatsMerged: 0,
            messagesAdded: restoredMsgCount,
            favoritesAdded: restoredFavorites.length,
            memoriesAdded: memIds.length,
            presetsAdded: presetIds.length,
            apiPresetsAdded: restoredApiPresets.length,
            worldbooksAdded: wbIds.length
          }
        };
      }

      // ===== 合并导入模式（保留现有数据，合并备份内容并去重） =====
      // 1. 世界书合并与去重
      var existingWbs = await listWorldBooks();
      var existingWbIds = await dbGetConfig(KEYS.WORLDBOOK_IDS);
      if (!Array.isArray(existingWbIds)) existingWbIds = existingWbs.map(function(w) { return w.id; });
      var wbIdMap = {};
      var wbByIdMap = {};
      var wbBySigMap = {};
      for (var ew = 0; ew < existingWbs.length; ew++) {
        wbByIdMap[existingWbs[ew].id] = existingWbs[ew];
        wbBySigMap[buildWorldBookSignature(existingWbs[ew])] = existingWbs[ew];
      }
      var wbAddedCount = 0;
      for (var iw = 0; iw < data.worldbooks.length; iw++) {
        var incWb = normalizeWorldBookRecord(data.worldbooks[iw], data.worldbooks[iw].id);
        var incWbSig = buildWorldBookSignature(incWb);
        if (wbByIdMap[incWb.id]) {
          var exWb = wbByIdMap[incWb.id];
          var mergedEntryInfo = mergeWorldBookEntriesDedup(exWb.entries, incWb.entries);
          if (mergedEntryInfo.added > 0 || (!exWb.description && incWb.description)) {
            var updatedWb = normalizeWorldBookRecord(Object.assign({}, exWb, {
              description: exWb.description || incWb.description,
              entries: mergedEntryInfo.entries
            }), exWb.id);
            await dbPutConfig(KEYS.WORLDBOOK_PREFIX + updatedWb.id, updatedWb);
            wbByIdMap[updatedWb.id] = updatedWb;
          }
          wbIdMap[incWb.id] = exWb.id;
        } else if (wbBySigMap[incWbSig]) {
          wbIdMap[incWb.id] = wbBySigMap[incWbSig].id;
        } else {
          await dbPutConfig(KEYS.WORLDBOOK_PREFIX + incWb.id, incWb);
          if (existingWbIds.indexOf(incWb.id) === -1) existingWbIds.unshift(incWb.id);
          wbByIdMap[incWb.id] = incWb;
          wbBySigMap[incWbSig] = incWb;
          wbIdMap[incWb.id] = incWb.id;
          wbAddedCount++;
        }
      }
      await dbPutConfig(KEYS.WORLDBOOK_IDS, existingWbIds);
      var allValidWbIds = {};
      Object.keys(wbByIdMap).forEach(function(id) { allValidWbIds[id] = true; });

      // 2. 预设与世界书关联聚合、合并与去重
      var existingPresets = await listPresets();
      var existingPresetIds = await dbGetConfig(KEYS.PRESET_IDS);
      if (!Array.isArray(existingPresetIds)) existingPresetIds = existingPresets.map(function(p) { return p.id; });
      var currentDefaultPresetId = await dbGetConfig(KEYS.DEFAULT_PRESET_ID);
      var presetIdMap = {};
      var presetByIdMap = {};
      var presetBySigMap = {};
      for (var ep = 0; ep < existingPresets.length; ep++) {
        presetByIdMap[existingPresets[ep].id] = existingPresets[ep];
        presetBySigMap[buildPresetSignature(existingPresets[ep])] = existingPresets[ep];
        if (!currentDefaultPresetId && existingPresets[ep].isDefault) {
          currentDefaultPresetId = existingPresets[ep].id;
        }
      }
      var extraPresetBindings = collectExtraPresetBindingsMap(data.worldbookAssociations);
      var presetAddedCount = 0;
      for (var ip = 0; ip < data.presets.length; ip++) {
        var incP = normalizePreset(data.presets[ip], data.presets[ip].id);
        var combinedIncWb = (incP.worldBookIds || []).concat(extraPresetBindings[incP.id] || []);
        var remappedWbIds = remapIdList(combinedIncWb, wbIdMap, allValidWbIds);
        var incPSig = buildPresetSignature(incP);

        if (presetByIdMap[incP.id]) {
          var exP = presetByIdMap[incP.id];
          var unionWbIds = normalizeWorldBookIdList((exP.worldBookIds || []).concat(remappedWbIds));
          if (unionWbIds.length !== (exP.worldBookIds || []).length) {
            var updP = normalizePreset(Object.assign({}, exP, { worldBookIds: unionWbIds }), exP.id);
            await dbPutConfig(KEYS.PRESET_PREFIX + updP.id, updP);
            presetByIdMap[updP.id] = updP;
          }
          presetIdMap[incP.id] = exP.id;
        } else if (presetBySigMap[incPSig]) {
          var sigP = presetBySigMap[incPSig];
          var sigUnionWb = normalizeWorldBookIdList((sigP.worldBookIds || []).concat(remappedWbIds));
          if (sigUnionWb.length !== (sigP.worldBookIds || []).length) {
            var updSigP = normalizePreset(Object.assign({}, sigP, { worldBookIds: sigUnionWb }), sigP.id);
            await dbPutConfig(KEYS.PRESET_PREFIX + updSigP.id, updSigP);
            presetByIdMap[updSigP.id] = updSigP;
            presetBySigMap[incPSig] = updSigP;
          }
          presetIdMap[incP.id] = sigP.id;
        } else {
          var shouldBeDefault = !currentDefaultPresetId && (incP.isDefault || incP.id === data.defaultPresetId);
          var newP = normalizePreset(Object.assign({}, incP, {
            worldBookIds: remappedWbIds,
            isDefault: shouldBeDefault
          }), incP.id);
          await dbPutConfig(KEYS.PRESET_PREFIX + newP.id, newP);
          if (existingPresetIds.indexOf(newP.id) === -1) existingPresetIds.unshift(newP.id);
          presetByIdMap[newP.id] = newP;
          presetBySigMap[incPSig] = newP;
          presetIdMap[incP.id] = newP.id;
          if (shouldBeDefault) currentDefaultPresetId = newP.id;
          presetAddedCount++;
        }
      }
      await dbPutConfig(KEYS.PRESET_IDS, existingPresetIds);
      if (currentDefaultPresetId) {
        await dbPutConfig(KEYS.DEFAULT_PRESET_ID, currentDefaultPresetId);
      }
      await dbPutConfig(KEYS.PRESETS_INIT, true);

      // 3. 对话会话与消息合并去重
      var existingChats = await listChats();
      var existingChatIds = await dbGetConfig(KEYS.CHAT_IDS);
      if (!Array.isArray(existingChatIds)) existingChatIds = existingChats.map(function(c) { return c.id; });
      var chatIdMap = {};
      var chatByIdMap = {};
      var chatByFpMap = {};
      for (var ec = 0; ec < existingChats.length; ec++) {
        chatByIdMap[existingChats[ec].id] = existingChats[ec];
        chatByFpMap[buildChatFingerprint(existingChats[ec])] = existingChats[ec];
      }
      var chatsAddedCount = 0;
      var chatsMergedCount = 0;
      var messagesAddedCount = 0;
      for (var ic = 0; ic < data.chats.length; ic++) {
        var incChat = normalizeChatRecord(data.chats[ic], data.chats[ic].id);
        var mappedPresetId = presetIdMap[incChat.presetId] || incChat.presetId || '';
        var mappedSnapshot = incChat.presetSnapshot ? buildPresetSnapshot(incChat.presetSnapshot) : null;
        if (mappedSnapshot) {
          if (mappedSnapshot.id && presetIdMap[mappedSnapshot.id]) {
            mappedSnapshot.id = presetIdMap[mappedSnapshot.id];
          }
          mappedSnapshot.worldBookIds = remapIdList(mappedSnapshot.worldBookIds, wbIdMap, allValidWbIds);
        }
        var incFp = buildChatFingerprint(incChat);
        var matchedChat = chatByIdMap[incChat.id] || chatByFpMap[incFp] || null;

        if (matchedChat) {
          var mergeChatRes = mergeChatRecordsDedup(matchedChat, incChat, mappedPresetId, mappedSnapshot);
          await dbPutConfig(KEYS.CHAT_PREFIX + matchedChat.id, mergeChatRes.chat);
          chatByIdMap[matchedChat.id] = mergeChatRes.chat;
          chatIdMap[incChat.id] = matchedChat.id;
          chatsMergedCount++;
          messagesAddedCount += mergeChatRes.addedMessages;
        } else {
          var newChat = normalizeChatRecord(Object.assign({}, incChat, {
            presetId: mappedPresetId,
            presetSnapshot: mappedSnapshot
          }), incChat.id);
          await dbPutConfig(KEYS.CHAT_PREFIX + newChat.id, newChat);
          if (existingChatIds.indexOf(newChat.id) === -1) existingChatIds.unshift(newChat.id);
          chatByIdMap[newChat.id] = newChat;
          chatByFpMap[incFp] = newChat;
          chatIdMap[incChat.id] = newChat.id;
          chatsAddedCount++;
          messagesAddedCount += newChat.messages.length;
        }
      }
      await dbPutConfig(KEYS.CHAT_IDS, existingChatIds);

      // 4. 接口与模型配置（合并模式：保留现有已配置项，空白项由备份补全）
      if (data.hasApiSection) {
        var exCustomApi = await getCustomApiConfig();
        if (data.apiConfig.customApi) {
          var incCA = data.apiConfig.customApi;
          var unionFetched = exCustomApi.fetchedModels.slice();
          for (var fmi = 0; fmi < incCA.fetchedModels.length; fmi++) {
            if (unionFetched.indexOf(incCA.fetchedModels[fmi]) === -1) {
              unionFetched.push(incCA.fetchedModels[fmi]);
            }
          }
          if (!exCustomApi.complete && !exCustomApi.baseUrl && !exCustomApi.apiKey) {
            await dbPutConfig(KEYS.API_CONFIG, Object.assign({}, incCA, { fetchedModels: unionFetched }));
          } else if (unionFetched.length !== exCustomApi.fetchedModels.length) {
            await dbPutConfig(KEYS.API_CONFIG, Object.assign({}, exCustomApi, { fetchedModels: unionFetched }));
          }
        }
        var exSummaryApi = await getSummaryApiConfig();
        if (data.apiConfig.summaryApi && !exSummaryApi.complete && !exSummaryApi.baseUrl && !exSummaryApi.apiKey) {
          await dbPutConfig(KEYS.SUMMARY_API_CONFIG, data.apiConfig.summaryApi);
        }
        var exAuxApi = await getAuxApiConfig();
        if (data.apiConfig.auxApi) {
          var incAux = data.apiConfig.auxApi;
          var unionAuxFetched = exAuxApi.fetchedModels.slice();
          for (var afmi = 0; afmi < incAux.fetchedModels.length; afmi++) {
            if (unionAuxFetched.indexOf(incAux.fetchedModels[afmi]) === -1) {
              unionAuxFetched.push(incAux.fetchedModels[afmi]);
            }
          }
          if (!exAuxApi.complete && !exAuxApi.baseUrl && !exAuxApi.apiKey && !exAuxApi.model && !exAuxApi.enabled) {
            await dbPutConfig(KEYS.AUX_API_CONFIG, Object.assign({}, incAux, { fetchedModels: unionAuxFetched }));
          } else if (unionAuxFetched.length !== exAuxApi.fetchedModels.length) {
            await dbPutConfig(KEYS.AUX_API_CONFIG, Object.assign({}, exAuxApi, { fetchedModels: unionAuxFetched }));
          }
        }
        var exSelectedModel = await getSelectedModel();
        if (!exSelectedModel && data.apiConfig.selectedModel) {
          await saveSelectedModel(data.apiConfig.selectedModel);
        }
      }
      var apiPresetsAddedCount = 0;
      if (data.hasApiSection && Array.isArray(data.apiConfig.apiPresets) && data.apiConfig.apiPresets.length) {
        var existingApiPresets = await listApiPresets();
        var apIdSet = {};
        var apSigSet = {};
        for (var eapi = 0; eapi < existingApiPresets.length; eapi++) {
          var eap = existingApiPresets[eapi];
          apIdSet[eap.id] = true;
          apSigSet[buildApiPresetDedupKey(eap)] = true;
        }
        for (var iapi = 0; iapi < data.apiConfig.apiPresets.length; iapi++) {
          var incAp = normalizeApiPresetRecord(data.apiConfig.apiPresets[iapi], data.apiConfig.apiPresets[iapi].id);
          if (!incAp.name) continue;
          var incApSig = buildApiPresetDedupKey(incAp);
          if (apSigSet[incApSig]) continue;
          if (apIdSet[incAp.id]) {
            incAp.id = generateApiPresetId();
          }
          existingApiPresets.push(incAp);
          apIdSet[incAp.id] = true;
          apSigSet[incApSig] = true;
          apiPresetsAddedCount++;
        }
        if (apiPresetsAddedCount > 0) {
          await dbPutConfig(KEYS.API_PRESETS, existingApiPresets);
        }
      }

      // 5. 记忆相关数据合并与去重
      var memAddedCount = 0;
      if (data.hasMemorySection) {
        if (data.memory.settings) {
          var exMemSettings = await getMemorySettings();
          if (!exMemSettings.updatedAt) {
            var latestSummaryApi = await getSummaryApiConfig();
            var mergedMemSettings = sanitizeMemorySettings(data.memory.settings, exMemSettings, {
              summaryApiComplete: !!(latestSummaryApi && latestSummaryApi.complete)
            });
            await dbPutConfig(KEYS.MEMORY_SETTINGS, mergedMemSettings);
          }
        }

        var existingMems = await listMemories();
        var existingMemIds = await dbGetConfig(KEYS.MEMORY_IDS);
        if (!Array.isArray(existingMemIds)) existingMemIds = existingMems.map(function(m) { return m.id; });
        var memByIdMap = {};
        var memByKeyMap = {};
        for (var em = 0; em < existingMems.length; em++) {
          memByIdMap[existingMems[em].id] = existingMems[em];
          memByKeyMap[buildMemoryDedupKey(existingMems[em])] = existingMems[em];
        }
        var memIdMap = {};
        var touchedNewMemIds = [];
        for (var im = 0; im < data.memory.memories.length; im++) {
          var incMem = normalizeMemoryRecord(data.memory.memories[im], data.memory.memories[im].id);
          if (!incMem.content) continue;
          if (incMem.sourceChatId && chatIdMap[incMem.sourceChatId]) {
            incMem.sourceChatId = chatIdMap[incMem.sourceChatId];
          }
          var mDedupKey = buildMemoryDedupKey(incMem);
          var matchedMem = memByIdMap[incMem.id] || memByKeyMap[mDedupKey] || null;
          if (matchedMem) {
            var mergedMem = mergeMemoryRecordsDedup(matchedMem, incMem, chatIdMap);
            await dbPutConfig(KEYS.MEMORY_PREFIX + matchedMem.id, mergedMem);
            memByIdMap[matchedMem.id] = mergedMem;
            memIdMap[incMem.id] = matchedMem.id;
          } else {
            await dbPutConfig(KEYS.MEMORY_PREFIX + incMem.id, incMem);
            if (existingMemIds.indexOf(incMem.id) === -1) existingMemIds.unshift(incMem.id);
            memByIdMap[incMem.id] = incMem;
            memByKeyMap[mDedupKey] = incMem;
            memIdMap[incMem.id] = incMem.id;
            touchedNewMemIds.push(incMem.id);
            memAddedCount++;
          }
        }
        // 修正新增记忆的关系引用 ID
        for (var tmi = 0; tmi < touchedNewMemIds.length; tmi++) {
          var nm = memByIdMap[touchedNewMemIds[tmi]];
          if (!nm) continue;
          var relChanged = false;
          var nextRels = (nm.relations || []).map(function(r) {
            var mappedT = memIdMap[r.targetId] || r.targetId;
            if (mappedT !== r.targetId) relChanged = true;
            return Object.assign({}, r, { targetId: mappedT });
          });
          var nextConf = remapIdList(nm.conflictWithIds, memIdMap, memByIdMap);
          if (nextConf.length !== (nm.conflictWithIds || []).length) relChanged = true;
          var nextSup = nm.supersedesId ? (memIdMap[nm.supersedesId] || nm.supersedesId) : '';
          var nextSupBy = nm.supersededById ? (memIdMap[nm.supersededById] || nm.supersededById) : '';
          if (nextSup !== nm.supersedesId || nextSupBy !== nm.supersededById) relChanged = true;
          if (relChanged) {
            var fixedNm = normalizeMemoryRecord(Object.assign({}, nm, {
              relations: nextRels,
              conflictWithIds: nextConf,
              supersedesId: nextSup,
              supersededById: nextSupBy
            }), nm.id);
            await dbPutConfig(KEYS.MEMORY_PREFIX + fixedNm.id, fixedNm);
          }
        }
        await dbPutConfig(KEYS.MEMORY_IDS, existingMemIds);

        // 合并记忆任务与去重
        var exTasks = await listMemoryTasks();
        var taskKeySet = {};
        var mergedTasks = [];
        for (var eti = 0; eti < exTasks.length; eti++) {
          var et = exTasks[eti];
          mergedTasks.push(et);
          taskKeySet[et.id] = true;
          if (et.turnKey) taskKeySet['tk:' + et.turnKey] = true;
        }
        for (var iti = 0; iti < data.memory.tasks.length; iti++) {
          var it = data.memory.tasks[iti];
          if (taskKeySet[it.id] || (it.turnKey && taskKeySet['tk:' + it.turnKey])) continue;
          if (it.chatId && chatIdMap[it.chatId]) it.chatId = chatIdMap[it.chatId];
          mergedTasks.push(it);
          taskKeySet[it.id] = true;
          if (it.turnKey) taskKeySet['tk:' + it.turnKey] = true;
        }
        await saveMemoryTasks(mergedTasks);

        // 合并已删除记忆签名与去重
        var exSigs = await listDeletedMemorySignatures();
        var sigNormSet = {};
        var mergedSigs = [];
        for (var esi = 0; esi < exSigs.length; esi++) {
          if (exSigs[esi] && exSigs[esi].norm && !sigNormSet[exSigs[esi].norm]) {
            sigNormSet[exSigs[esi].norm] = true;
            mergedSigs.push(exSigs[esi]);
          }
        }
        for (var isi = 0; isi < data.memory.deletedSignatures.length; isi++) {
          var isig = data.memory.deletedSignatures[isi];
          if (isig && isig.norm && !sigNormSet[isig.norm]) {
            sigNormSet[isig.norm] = true;
            mergedSigs.push(isig);
          }
        }
        mergedSigs.sort(function(a, b) { return (b.deletedAt || 0) - (a.deletedAt || 0); });
        await dbPutConfig(KEYS.DELETED_MEMORY_SIGS, mergedSigs.slice(0, 100));
      }

      // 5.5 收藏消息合并与去重
      var favAddedCount = 0;
      if (data.favorites && data.favorites.length) {
        var existingFavs = await listFavorites();
        var favKeySet = {};
        var favIdSet = {};
        for (var efi = 0; efi < existingFavs.length; efi++) {
          var ef = existingFavs[efi];
          favIdSet[ef.id] = true;
          favKeySet[buildFavoriteLookupKey(ef.chatId, ef.messageId, ef.role, ef.content)] = true;
        }
        for (var ifi = 0; ifi < data.favorites.length; ifi++) {
          var incFav = normalizeFavoriteRecord(data.favorites[ifi]);
          if (!incFav.content.trim()) continue;
          if (incFav.chatId && chatIdMap[incFav.chatId]) {
            incFav.chatId = chatIdMap[incFav.chatId];
          }
          var incFavKey = buildFavoriteLookupKey(incFav.chatId, incFav.messageId, incFav.role, incFav.content);
          if (favKeySet[incFavKey] || favIdSet[incFav.id]) continue;
          existingFavs.push(incFav);
          favIdSet[incFav.id] = true;
          favKeySet[incFavKey] = true;
          favAddedCount++;
        }
        if (favAddedCount > 0) {
          existingFavs.sort(function(a, b) { return (b.createdAt || 0) - (a.createdAt || 0); });
          await saveFavoritesList(existingFavs);
        }
      }

      // 6. 个人资料、个性化、外观、常规设置（保留本地已修改项，未配置项由备份补全）
      if (data.profile) {
        var exProfileRaw = await dbGetConfig(KEYS.PROFILE);
        if (!exProfileRaw || !Number(exProfileRaw.updatedAt)) {
          await dbPutConfig(KEYS.PROFILE, data.profile);
        }
      }
      if (data.personalization) {
        var exPers = await getPersonalization();
        if (!exPers.updatedAt && !exPers.customInstructions && !exPers.userPreferences) {
          await dbPutConfig(KEYS.PERSONALIZATION, data.personalization);
        }
      }
      if (data.appearance) {
        var exApp = await getAppearance();
        if (!exApp.updatedAt) {
          await dbPutConfig(KEYS.APPEARANCE, data.appearance);
        }
      }
      if (data.general) {
        var exGen = await getGeneralSettings();
        if (!exGen.updatedAt) {
          await dbPutConfig(KEYS.GENERAL, data.general);
        }
      }

      return {
        ok: true,
        mode: 'merge',
        version: parsed.version,
        isLegacyBackup: parsed.isLegacyBackup,
        stats: {
          chatsAdded: chatsAddedCount,
          chatsMerged: chatsMergedCount,
          messagesAdded: messagesAddedCount,
          favoritesAdded: favAddedCount,
          memoriesAdded: memAddedCount,
          presetsAdded: presetAddedCount,
          apiPresetsAdded: apiPresetsAddedCount,
          worldbooksAdded: wbAddedCount
        }
      };
    } catch (err) {
      // 任何写入异常均自动回滚知屿快照，确保原有知屿数据与其他应用数据零损失
      try {
        await restoreWorkspaceSnapshot(snapshot);
      } catch (rbErr) {
        console.error('[AiWorkspaceStorage] rollback failed:', rbErr);
      }
      return {
        ok: false,
        rolledBack: true,
        error: '导入过程中发生异常，已自动恢复原数据：' + String((err && err.message) || '未知错误')
      };
    }
  }

  function validateScope(scope) {
    var clean = String(scope || '').trim();
    if (clean !== 'zhiyu' && clean !== 'dream') {
      var err = new Error('非法的业务作用域: ' + scope);
      err.code = 'INVALID_SCOPE';
      throw err;
    }
    return clean;
  }

  function getRegexRuleIdsKey(scope) {
    return 'aiw_regex_rule_ids_' + scope;
  }

  function getRegexRuleKey(id) {
    return 'aiw_regex_rule_' + String(id || '').trim();
  }

  function normalizeRegexRuleRecord(raw, scope) {
    if (!raw || typeof raw !== 'object') return null;
    var cleanScope = String(raw.scope || scope || '').trim();
    if (cleanScope !== 'zhiyu' && cleanScope !== 'dream') return null;
    var now = Date.now();
    var createdAtNum = Number(raw.createdAt);
    var createdAtVal = Number.isFinite(createdAtNum) ? createdAtNum : now;
    var updatedAtNum = Number(raw.updatedAt);
    var updatedAtVal = Number.isFinite(updatedAtNum) ? updatedAtNum : createdAtVal;
    var orderNum = Number(raw.order);
    var orderVal = Number.isFinite(orderNum) ? orderNum : 0;
    var modeVal = String(raw.mode || 'general').trim() === 'tool' ? 'tool' : 'general';
    var categoryVal = raw.category != null ? String(raw.category).trim() : null;
    if (categoryVal !== 'component' && categoryVal !== 'symbol' && categoryVal !== 'textStyle' && categoryVal !== 'filter') {
      categoryVal = null;
    }

    var toolOpts = null;
    if (modeVal === 'tool' && raw.toolOptions && typeof raw.toolOptions === 'object') {
      if (categoryVal === 'component') {
        var cType = String(raw.toolOptions.componentType || 'static').trim().toLowerCase();
        toolOpts = {
          componentType: cType === 'dynamic' ? 'dynamic' : 'static'
        };
      } else if (categoryVal === 'symbol') {
        toolOpts = {
          startSymbol: raw.toolOptions.startSymbol != null && String(raw.toolOptions.startSymbol) !== '' ? String(raw.toolOptions.startSymbol) : '“',
          endSymbol: raw.toolOptions.endSymbol != null && String(raw.toolOptions.endSymbol) !== '' ? String(raw.toolOptions.endSymbol) : '”',
          allowMultiline: raw.toolOptions.allowMultiline === true
        };
      } else if (categoryVal === 'textStyle') {
        var stType = String(raw.toolOptions.styleType || 'text').trim().toLowerCase();
        if (stType !== 'text' && stType !== 'emoji' && stType !== 'image') stType = 'text';
        toolOpts = {
          styleType: stType,
          keywords: Array.isArray(raw.toolOptions.keywords) ? raw.toolOptions.keywords : [],
          caseSensitive: raw.toolOptions.caseSensitive !== false,
          textStyle: raw.toolOptions.textStyle && typeof raw.toolOptions.textStyle === 'object' ? raw.toolOptions.textStyle : {},
          emojiContent: raw.toolOptions.emojiContent != null ? String(raw.toolOptions.emojiContent) : '',
          imageContent: raw.toolOptions.imageContent && typeof raw.toolOptions.imageContent === 'object' ? raw.toolOptions.imageContent : {}
        };
      } else if (categoryVal === 'filter') {
        var fType = String(raw.toolOptions.filterType || 'literal').trim().toLowerCase();
        if (fType !== 'literal' && fType !== 'symbol' && fType !== 'xml') fType = 'literal';
        toolOpts = {
          filterType: fType,
          keywords: Array.isArray(raw.toolOptions.keywords) ? raw.toolOptions.keywords : [],
          caseSensitive: raw.toolOptions.caseSensitive !== false,
          startSymbol: raw.toolOptions.startSymbol != null && String(raw.toolOptions.startSymbol) !== '' ? String(raw.toolOptions.startSymbol) : '[隐藏]',
          endSymbol: raw.toolOptions.endSymbol != null && String(raw.toolOptions.endSymbol) !== '' ? String(raw.toolOptions.endSymbol) : '[/隐藏]',
          allowMultiline: raw.toolOptions.allowMultiline !== false,
          tagName: String(raw.toolOptions.tagName || 'thoughts').trim()
        };
      }
    } else if (modeVal === 'tool' && categoryVal === 'component') {
      toolOpts = { componentType: 'static' };
    } else if (modeVal === 'tool' && categoryVal === 'symbol') {
      toolOpts = { startSymbol: '“', endSymbol: '”', allowMultiline: false };
    } else if (modeVal === 'tool' && categoryVal === 'textStyle') {
      toolOpts = { styleType: 'text', keywords: [], caseSensitive: true, textStyle: {}, emojiContent: '', imageContent: {} };
    } else if (modeVal === 'tool' && categoryVal === 'filter') {
      toolOpts = { filterType: 'literal', keywords: [], caseSensitive: true, startSymbol: '[隐藏]', endSymbol: '[/隐藏]', allowMultiline: true, tagName: 'thoughts' };
    }

    var normalizedCaptures = [];
    if (Array.isArray(raw.captures)) {
      normalizedCaptures = raw.captures
        .filter(function(c) { return c && typeof c === 'object' && Number.isFinite(Number(c.index)); })
        .map(function(c) {
          return {
            index: Number(c.index),
            fieldName: c.fieldName != null ? String(c.fieldName) : null,
            label: c.label != null ? String(c.label) : '',
            name: c.name != null ? String(c.name) : null
          };
        });
    }

    var bindingVal = null;
    if (raw.binding && typeof raw.binding === 'object') {
      if (global.AiWorkspaceRegexAIOutput && typeof global.AiWorkspaceRegexAIOutput.normalizeBinding === 'function') {
        bindingVal = global.AiWorkspaceRegexAIOutput.normalizeBinding(raw.binding, cleanScope);
      } else {
        var bTargets = raw.binding.messageTargets && typeof raw.binding.messageTargets === 'object' ? raw.binding.messageTargets : {};
        bindingVal = {
          usageScope: String(raw.binding.usageScope || 'global').trim(),
          boundIds: Array.isArray(raw.binding.boundIds) ? raw.binding.boundIds.map(String).filter(Boolean) : [],
          messageTargets: {
            aiReply: bTargets.aiReply !== false,
            userMessage: bTargets.userMessage === true,
            greeting: bTargets.greeting === true
          },
          inheritStoryBindings: raw.binding.inheritStoryBindings === true,
          needsRebind: raw.binding.needsRebind === true,
          bindingRevision: Number(raw.binding.bindingRevision) || 1
        };
      }
    }

    var aiOutputVal = null;
    if (raw.aiOutput && typeof raw.aiOutput === 'object') {
      if (global.AiWorkspaceRegexAIOutput && typeof global.AiWorkspaceRegexAIOutput.normalizeAIOutputConfig === 'function') {
        aiOutputVal = global.AiWorkspaceRegexAIOutput.normalizeAIOutputConfig(raw.aiOutput);
      } else {
        aiOutputVal = {
          enabled: raw.aiOutput.enabled === true,
          template: raw.aiOutput.template != null ? String(raw.aiOutput.template) : '',
          timing: String(raw.aiOutput.timing || 'replyEnd').trim(),
          timingCondition: raw.aiOutput.timingCondition != null ? String(raw.aiOutput.timingCondition) : '',
          requirements: raw.aiOutput.requirements != null ? String(raw.aiOutput.requirements) : '',
          constraints: raw.aiOutput.constraints != null ? String(raw.aiOutput.constraints) : '',
          customInstruction: raw.aiOutput.customInstruction != null ? String(raw.aiOutput.customInstruction) : '',
          instructionMode: raw.aiOutput.instructionMode === 'custom' ? 'custom' : 'structured',
          outputGroup: raw.aiOutput.outputGroup != null ? String(raw.aiOutput.outputGroup).trim() : '',
          initialStateExample: raw.aiOutput.initialStateExample != null ? String(raw.aiOutput.initialStateExample) : '',
          revision: Number(raw.aiOutput.revision) || 1,
          schemaVersion: 1
        };
      }
    }

    var recordObj = {
      schemaVersion: Number(raw.schemaVersion) || 1,
      id: String(raw.id || '').trim(),
      name: String(raw.name || '').trim(),
      description: String(raw.description || '').trim(),
      scope: cleanScope,
      mode: modeVal,
      category: modeVal === 'tool' ? categoryVal : null,
      toolOptions: toolOpts,
      captures: normalizedCaptures,
      target: String(raw.target != null ? raw.target : '').trim(),
      pattern: raw.pattern != null ? String(raw.pattern) : '',
      flags: raw.flags != null ? String(raw.flags).trim() : 'g',
      replacement: raw.replacement != null ? String(raw.replacement) : '',
      enabled: raw.enabled !== false,
      userVisible: raw.userVisible === true,
      localCss: typeof raw.localCss === 'string' ? raw.localCss.slice(0, MAX_REGEX_GLOBAL_CSS_LEN) : '',
      localCssEnabled: raw.localCssEnabled === true,
      useGlobalCss: raw.useGlobalCss !== false,
      order: orderVal,
      createdAt: typeof raw.createdAt === 'string' && raw.createdAt.length > 10 ? raw.createdAt : new Date(createdAtVal).toISOString(),
      updatedAt: typeof raw.updatedAt === 'string' && raw.updatedAt.length > 10 ? raw.updatedAt : new Date(updatedAtVal).toISOString()
    };
    if (bindingVal) recordObj.binding = bindingVal;
    if (aiOutputVal) recordObj.aiOutput = aiOutputVal;
    return recordObj;
  }

  async function listRegexRules(scope) {
    var cleanScope = validateScope(scope);
    var idsKey = getRegexRuleIdsKey(cleanScope);
    var ids = await dbGetConfig(idsKey);
    var rules = [];
    if (Array.isArray(ids) && ids.length > 0) {
      var seen = {};
      for (var i = 0; i < ids.length; i++) {
        var rid = String(ids[i] || '').trim();
        if (!rid || seen[rid]) continue;
        seen[rid] = true;
        var raw = await dbGetConfig(getRegexRuleKey(rid));
        var norm = normalizeRegexRuleRecord(raw, cleanScope);
        if (norm && norm.scope === cleanScope) {
          rules.push(norm);
        }
      }
    }
    rules.sort(function(a, b) {
      var ordDiff = (Number(a.order) || 0) - (Number(b.order) || 0);
      if (ordDiff !== 0) return ordDiff;
      return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
    });
    return deepClone(rules);
  }

  async function getRegexRule(scope, id) {
    var cleanScope = validateScope(scope);
    var rid = String(id || '').trim();
    if (!rid) return null;
    var raw = await dbGetConfig(getRegexRuleKey(rid));
    var norm = normalizeRegexRuleRecord(raw, cleanScope);
    if (!norm || norm.scope !== cleanScope) return null;
    return deepClone(norm);
  }

  var _regexRuleEpochs = {
    zhiyu: 1,
    dream: 1
  };
  var _regexRulesChangedListeners = [];

  function getRegexRuleEpoch(scope) {
    var cleanScope = validateScope(scope);
    return Number(_regexRuleEpochs[cleanScope]) || 1;
  }

  function onRegexRulesChanged(listener) {
    if (typeof listener !== 'function') {
      return function() {};
    }
    if (_regexRulesChangedListeners.indexOf(listener) === -1) {
      _regexRulesChangedListeners.push(listener);
    }
    return function unsubscribe() {
      offRegexRulesChanged(listener);
    };
  }

  function offRegexRulesChanged(listener) {
    var idx = _regexRulesChangedListeners.indexOf(listener);
    if (idx !== -1) {
      _regexRulesChangedListeners.splice(idx, 1);
    }
  }

  function emitRegexRulesChanged(cleanScope, reason, affectsExecution, extra) {
    if (affectsExecution) {
      _regexRuleEpochs[cleanScope] = (Number(_regexRuleEpochs[cleanScope]) || 1) + 1;
    }
    var payload = Object.freeze(Object.assign({
      scope: cleanScope,
      reason: String(reason || 'update'),
      affectsExecution: !!affectsExecution,
      epoch: Number(_regexRuleEpochs[cleanScope]) || 1,
      timestamp: Date.now()
    }, extra && typeof extra === 'object' ? extra : {}));

    var snapshot = _regexRulesChangedListeners.slice();
    for (var i = 0; i < snapshot.length; i++) {
      try {
        snapshot[i](payload);
      } catch (cbErr) {
        console.warn('[AiWorkspaceStorage] regex change listener error:', cbErr);
      }
    }
  }

  async function createRegexRule(scope, data) {
    var cleanScope = validateScope(scope);
    var src = data && typeof data === 'object' ? data : {};
    var name = String(src.name == null ? '' : src.name).trim();
    if (!name) {
      var emptyErr = new Error('请输入正则规则名称');
      emptyErr.code = 'EMPTY_NAME';
      throw emptyErr;
    }
    var idsKey = getRegexRuleIdsKey(cleanScope);
    var existingIds = await dbGetConfig(idsKey);
    var cleanExistingIds = Array.isArray(existingIds)
      ? existingIds.filter(Boolean).map(String)
      : [];

    var id = 'regex_' + Date.now() + '_' + Math.random().toString(36).slice(2, 8);
    var attempts = 0;
    while (
      cleanExistingIds.indexOf(id) >= 0 ||
      (await dbGetConfig(getRegexRuleKey(id)))
    ) {
      attempts += 1;
      if (attempts > 12) {
        var idErr = new Error('无法生成唯一正则规则 ID，请重试');
        idErr.code = 'ID_COLLISION';
        throw idErr;
      }
      id = 'regex_' + Date.now() + '_' + Math.random().toString(36).slice(2, 8);
    }

    var now = Date.now();
    var recordData = Object.assign({}, src, {
      id: id,
      scope: cleanScope,
      name: name,
      createdAt: now,
      updatedAt: now,
      order: cleanExistingIds.length
    });
    var record = normalizeRegexRuleRecord(recordData, cleanScope);
    var ruleKey = getRegexRuleKey(id);
    var nextIds = cleanExistingIds.concat([id]);

    await dbPutConfig(ruleKey, record);
    try {
      await dbPutConfig(idsKey, nextIds);
    } catch (indexErr) {
      try {
        await dbDeleteConfig(ruleKey);
      } catch (_) {}
      throw indexErr;
    }
    emitRegexRulesChanged(cleanScope, 'create', record.enabled === true, { ruleId: record.id });
    return deepClone(record);
  }

  async function updateRegexRule(scope, id, patch) {
    var cleanScope = validateScope(scope);
    var rid = String(id || '').trim();
    if (!rid) {
      var notFoundErr = new Error('未指定要更新的正则规则 ID');
      notFoundErr.code = 'RULE_NOT_FOUND';
      throw notFoundErr;
    }
    var existing = await getRegexRule(cleanScope, rid);
    if (!existing || existing.scope !== cleanScope) {
      var notFoundErr2 = new Error('正则规则不存在或无权访问');
      notFoundErr2.code = 'RULE_NOT_FOUND';
      throw notFoundErr2;
    }
    var srcPatch = patch && typeof patch === 'object' ? patch : {};
    var mergedData = Object.assign({}, existing, srcPatch, {
      id: existing.id,
      scope: existing.scope,
      createdAt: existing.createdAt,
      updatedAt: Date.now()
    });
    if (srcPatch.name != null) {
      var nameClean = String(srcPatch.name).trim();
      if (!nameClean) {
        var nameErr = new Error('正则规则名称不能为空');
        nameErr.code = 'EMPTY_NAME';
        throw nameErr;
      }
      mergedData.name = nameClean;
    }
    var updatedRecord = normalizeRegexRuleRecord(mergedData, cleanScope);
    var ruleKey = getRegexRuleKey(rid);
    await dbPutConfig(ruleKey, updatedRecord);
    var bindingChanged = JSON.stringify(existing.binding || null) !== JSON.stringify(updatedRecord.binding || null);
    var aiOutputChanged = JSON.stringify(existing.aiOutput || null) !== JSON.stringify(updatedRecord.aiOutput || null);
    var localCssChanged = (
      (existing.localCss || '') !== (updatedRecord.localCss || '') ||
      (existing.localCssEnabled === true) !== (updatedRecord.localCssEnabled === true) ||
      (existing.useGlobalCss !== false) !== (updatedRecord.useGlobalCss !== false)
    );
    var affectsExecution = (
      existing.pattern !== updatedRecord.pattern ||
      existing.flags !== updatedRecord.flags ||
      existing.replacement !== updatedRecord.replacement ||
      existing.enabled !== updatedRecord.enabled ||
      Number(existing.order) !== Number(updatedRecord.order) ||
      bindingChanged
    );
    var reason = 'update';
    if (existing.enabled !== updatedRecord.enabled) {
      reason = updatedRecord.enabled ? 'enable' : 'disable';
    } else if (!affectsExecution && existing.userVisible !== updatedRecord.userVisible) {
      reason = 'visibility';
    } else if (!affectsExecution && aiOutputChanged) {
      reason = 'aiOutput';
    } else if (!affectsExecution && localCssChanged) {
      reason = 'localCss';
    }
    emitRegexRulesChanged(cleanScope, reason, affectsExecution, { ruleId: updatedRecord.id });
    return deepClone(updatedRecord);
  }

  async function deleteRegexRule(scope, id) {
    var cleanScope = validateScope(scope);
    var rid = String(id || '').trim();
    if (!rid) return false;
    var existing = await getRegexRule(cleanScope, rid);
    if (!existing || existing.scope !== cleanScope) {
      return false;
    }
    var ruleKey = getRegexRuleKey(rid);
    var idsKey = getRegexRuleIdsKey(cleanScope);
    var existingIds = await dbGetConfig(idsKey);
    var nextIds = Array.isArray(existingIds)
      ? existingIds.filter(function(i) { return String(i).trim() !== rid; }).map(String)
      : [];

    await dbDeleteConfig(ruleKey);
    try {
      await dbPutConfig(idsKey, nextIds);
    } catch (indexErr) {
      console.warn('[AiWorkspaceStorage] deleteRegexRule index update failed:', indexErr);
    }
    emitRegexRulesChanged(cleanScope, 'delete', existing.enabled === true, { ruleId: rid });
    return true;
  }

  async function setRegexRuleEnabled(scope, id, enabled) {
    return await updateRegexRule(scope, id, { enabled: !!enabled });
  }

  async function setRegexRuleVisibility(scope, id, visible) {
    return await updateRegexRule(scope, id, { userVisible: !!visible });
  }

  async function reorderRegexRules(scope, orderedIds) {
    var cleanScope = validateScope(scope);
    if (!Array.isArray(orderedIds)) {
      var err = new Error('orderedIds 必须为数组');
      err.code = 'INVALID_ORDER_IDS';
      throw err;
    }
    var idsKey = getRegexRuleIdsKey(cleanScope);
    var currentRules = await listRegexRules(cleanScope);
    var currentMap = {};
    currentRules.forEach(function(r) {
      currentMap[r.id] = r;
    });

    var cleanOrdered = orderedIds.map(String).filter(Boolean);
    if (cleanOrdered.length !== currentRules.length) {
      var lenErr = new Error('排序 ID 数量与当前作用域规则数量不匹配');
      lenErr.code = 'INVALID_ORDER_IDS';
      throw lenErr;
    }
    for (var i = 0; i < cleanOrdered.length; i++) {
      var rid = cleanOrdered[i];
      if (!currentMap[rid]) {
        var mixErr = new Error('排序 ID 包含不存在或不属于当前作用域的规则 ID: ' + rid);
        mixErr.code = 'INVALID_ORDER_IDS';
        throw mixErr;
      }
    }

    var nextIds = [];
    for (var j = 0; j < cleanOrdered.length; j++) {
      var id = cleanOrdered[j];
      var rule = currentMap[id];
      rule.order = j;
      rule.updatedAt = new Date().toISOString();
      var norm = normalizeRegexRuleRecord(rule, cleanScope);
      await dbPutConfig(getRegexRuleKey(id), norm);
      nextIds.push(id);
    }
    await dbPutConfig(idsKey, nextIds);
    emitRegexRulesChanged(cleanScope, 'reorder', true, { orderedIds: nextIds.slice() });
    return await listRegexRules(cleanScope);
  }

  function validateRegexPattern(pattern, flags) {
    var pat = String(pattern != null ? pattern : '');
    if (!pat) {
      return { valid: false, error: '正则表达式不能为空' };
    }
    var flg = String(flags != null ? flags : 'g').trim();
    var validFlagsChars = ['g', 'i', 'm', 's', 'u', 'y', 'd', 'v'];
    var seenFlags = {};
    var hasU = false;
    var hasV = false;
    for (var i = 0; i < flg.length; i++) {
      var c = flg.charAt(i);
      if (validFlagsChars.indexOf(c) === -1) {
        return { valid: false, error: '包含未知的修饰符: ' + c };
      }
      if (seenFlags[c]) {
        return { valid: false, error: '修饰符不能重复: ' + c };
      }
      seenFlags[c] = true;
      if (c === 'u') hasU = true;
      if (c === 'v') hasV = true;
    }
    if (hasU && hasV) {
      return { valid: false, error: '修饰符 u 和 v 不能同时启用' };
    }
    try {
      new RegExp(pat, flg);
      return { valid: true, error: null };
    } catch (err) {
      return { valid: false, error: String((err && err.message) || '正则表达式语法错误') };
    }
  }

  // ===== 第 10.4 阶段：业务级全局 CSS 持久化、版本追踪与事件通知（按 zhiyu/dream 严格隔离） =====
  var MAX_REGEX_GLOBAL_CSS_LEN = 32768;
  var _regexGlobalCssRevisions = {
    zhiyu: 0,
    dream: 0
  };
  var _regexGlobalCssMemoryCache = {
    zhiyu: null,
    dream: null
  };
  var _regexGlobalCssChangedListeners = [];

  function getRegexGlobalCssKey(scope) {
    return 'aiw_regex_global_css_' + validateScope(scope);
  }

  function normalizeRegexGlobalCssRecord(raw, cleanScope) {
    var src = raw && typeof raw === 'object' ? raw : {};
    var revNum = Number(src.revision);
    var revVal = (Number.isFinite(revNum) && revNum >= 0) ? Math.floor(revNum) : 0;
    var cssStr = typeof src.css === 'string' ? src.css : '';
    var createdAtVal = (typeof src.createdAt === 'string' && src.createdAt.length > 10) ? src.createdAt : null;
    var updatedAtVal = (typeof src.updatedAt === 'string' && src.updatedAt.length > 10) ? src.updatedAt : null;
    return {
      schemaVersion: 1,
      scope: cleanScope,
      enabled: src.enabled === true,
      css: cssStr,
      revision: revVal,
      createdAt: createdAtVal,
      updatedAt: updatedAtVal
    };
  }

  function syncGlobalCssCacheAndRevision(cleanScope, record) {
    if (!record) return;
    _regexGlobalCssMemoryCache[cleanScope] = deepClone(record);
    var recRev = Number(record.revision) || 0;
    if (recRev > (Number(_regexGlobalCssRevisions[cleanScope]) || 0)) {
      _regexGlobalCssRevisions[cleanScope] = recRev;
    }
  }

  function getRegexGlobalCssSync(scope) {
    var cleanScope = validateScope(scope);
    if (_regexGlobalCssMemoryCache[cleanScope]) {
      return deepClone(_regexGlobalCssMemoryCache[cleanScope]);
    }
    var key = getRegexGlobalCssKey(cleanScope);
    var cache = readLocalCache();
    if (cache && cache[key] !== undefined) {
      var norm = normalizeRegexGlobalCssRecord(cache[key], cleanScope);
      syncGlobalCssCacheAndRevision(cleanScope, norm);
      return deepClone(norm);
    }
    return normalizeRegexGlobalCssRecord(null, cleanScope);
  }

  function getRegexGlobalCssRevision(scope) {
    var cleanScope = validateScope(scope);
    var mem = _regexGlobalCssMemoryCache[cleanScope];
    if (!mem) {
      getRegexGlobalCssSync(cleanScope);
    }
    return Number(_regexGlobalCssRevisions[cleanScope]) || 0;
  }

  function onRegexGlobalCssChanged(listener) {
    if (typeof listener !== 'function') {
      return function() {};
    }
    if (_regexGlobalCssChangedListeners.indexOf(listener) === -1) {
      _regexGlobalCssChangedListeners.push(listener);
    }
    return function unsubscribe() {
      offRegexGlobalCssChanged(listener);
    };
  }

  function offRegexGlobalCssChanged(listener) {
    var idx = _regexGlobalCssChangedListeners.indexOf(listener);
    if (idx !== -1) {
      _regexGlobalCssChangedListeners.splice(idx, 1);
    }
  }

  function emitRegexGlobalCssChanged(cleanScope, reason, affectsRender, extra) {
    var nextRev = Math.max(
      Number(_regexGlobalCssRevisions[cleanScope]) || 0,
      Number(extra && extra.revision) || 0
    );
    _regexGlobalCssRevisions[cleanScope] = nextRev;
    var payload = Object.freeze(Object.assign({
      scope: cleanScope,
      reason: String(reason || 'update'),
      affectsRender: !!affectsRender,
      revision: nextRev,
      enabled: !!(extra && extra.enabled),
      timestamp: Date.now()
    }, extra && typeof extra === 'object' ? extra : {}));

    var snapshot = _regexGlobalCssChangedListeners.slice();
    for (var i = 0; i < snapshot.length; i++) {
      try {
        snapshot[i](payload);
      } catch (cbErr) {
        console.warn('[AiWorkspaceStorage] global css change listener error:', cbErr);
      }
    }
  }

  async function getRegexGlobalCss(scope) {
    var cleanScope = validateScope(scope);
    var key = getRegexGlobalCssKey(cleanScope);
    var raw = await dbGetConfig(key);
    var norm = normalizeRegexGlobalCssRecord(raw, cleanScope);
    syncGlobalCssCacheAndRevision(cleanScope, norm);
    return deepClone(norm);
  }

  function validateGlobalCssForPersistence(cssText, requireValid, requireNonEmpty) {
    var str = typeof cssText === 'string' ? cssText : '';
    if (str.length > MAX_REGEX_GLOBAL_CSS_LEN) {
      var lenErr = new Error('全局 CSS 长度 (' + str.length + ' 字符) 超过安全上限 (' + MAX_REGEX_GLOBAL_CSS_LEN + ' 字符)');
      lenErr.code = 'GLOBAL_CSS_TOO_LONG';
      throw lenErr;
    }
    if (requireNonEmpty && !str.trim()) {
      var emptyErr = new Error('启用全局 CSS 前请先填写有效的 CSS 样式内容');
      emptyErr.code = 'GLOBAL_CSS_EMPTY';
      throw emptyErr;
    }
    if (!requireValid || !str.trim()) return null;
    var previewApi = global.AiWorkspaceRegexPreview;
    if (previewApi && typeof previewApi.inspectGlobalCss === 'function') {
      var inspection = previewApi.inspectGlobalCss(str);
      if (!inspection.valid) {
        var firstErr = (inspection.blockingErrors && inspection.blockingErrors[0]) || '全局 CSS 语法或结构不合法，无法保存';
        var synErr = new Error(firstErr);
        synErr.code = inspection.overLimit ? 'GLOBAL_CSS_OVER_LIMIT' : 'GLOBAL_CSS_INVALID_SYNTAX';
        synErr.inspection = inspection;
        throw synErr;
      }
      return inspection;
    }
    return null;
  }

  async function saveRegexGlobalCss(scope, data) {
    var cleanScope = validateScope(scope);
    var src = data && typeof data === 'object' ? data : {};
    var prev = await getRegexGlobalCss(cleanScope);
    var hasCssField = Object.prototype.hasOwnProperty.call(src, 'css');
    if (hasCssField && src.css != null && typeof src.css !== 'string') {
      var typeErr = new Error('全局 CSS 内容必须为字符串');
      typeErr.code = 'INVALID_CSS_TYPE';
      throw typeErr;
    }
    var nextCss = hasCssField ? (src.css == null ? '' : String(src.css)) : prev.css;
    var nextEnabled = Object.prototype.hasOwnProperty.call(src, 'enabled')
      ? (src.enabled === true)
      : prev.enabled;

    // 当保存新 CSS 或启用样式时，严格执行语法/结构/预算校验（仅停用受损历史样式时允许安全放行）
    var shouldValidate = hasCssField || nextEnabled;
    if (shouldValidate) {
      validateGlobalCssForPersistence(nextCss, true, nextEnabled);
    }

    var nowIso = new Date().toISOString();
    var baseRev = Math.max(Number(prev.revision) || 0, Number(_regexGlobalCssRevisions[cleanScope]) || 0);
    var nextRev = baseRev + 1;
    var nextRecord = {
      schemaVersion: 1,
      scope: cleanScope,
      enabled: nextEnabled,
      css: nextCss,
      revision: nextRev,
      createdAt: prev.createdAt || nowIso,
      updatedAt: nowIso
    };

    var key = getRegexGlobalCssKey(cleanScope);
    await dbPutConfig(key, nextRecord);
    syncGlobalCssCacheAndRevision(cleanScope, nextRecord);

    var affectsRender = (prev.enabled !== nextRecord.enabled) || (nextRecord.enabled && prev.css !== nextRecord.css);
    var reason = 'update';
    if (prev.enabled !== nextRecord.enabled) {
      reason = nextRecord.enabled ? 'enable' : 'disable';
    }
    emitRegexGlobalCssChanged(cleanScope, reason, affectsRender, {
      revision: nextRev,
      enabled: nextRecord.enabled
    });
    return deepClone(nextRecord);
  }

  async function setRegexGlobalCssEnabled(scope, enabled) {
    var cleanScope = validateScope(scope);
    var nextEnabled = enabled === true;
    var prev = await getRegexGlobalCss(cleanScope);
    if (nextEnabled) {
      validateGlobalCssForPersistence(prev.css, true, true);
    }
    var nowIso = new Date().toISOString();
    var baseRev = Math.max(Number(prev.revision) || 0, Number(_regexGlobalCssRevisions[cleanScope]) || 0);
    var nextRev = baseRev + 1;
    var nextRecord = {
      schemaVersion: 1,
      scope: cleanScope,
      enabled: nextEnabled,
      css: prev.css,
      revision: nextRev,
      createdAt: prev.createdAt || nowIso,
      updatedAt: nowIso
    };

    var key = getRegexGlobalCssKey(cleanScope);
    await dbPutConfig(key, nextRecord);
    syncGlobalCssCacheAndRevision(cleanScope, nextRecord);

    var affectsRender = prev.enabled !== nextRecord.enabled;
    emitRegexGlobalCssChanged(cleanScope, nextEnabled ? 'enable' : 'disable', affectsRender, {
      revision: nextRev,
      enabled: nextRecord.enabled
    });
    return deepClone(nextRecord);
  }

  var regexApiService = {
    MAX_REGEX_GLOBAL_CSS_LEN: MAX_REGEX_GLOBAL_CSS_LEN,
    listRegexRules: listRegexRules,
    getRegexRule: getRegexRule,
    createRegexRule: createRegexRule,
    updateRegexRule: updateRegexRule,
    deleteRegexRule: deleteRegexRule,
    setRegexRuleEnabled: setRegexRuleEnabled,
    setRegexRuleVisibility: setRegexRuleVisibility,
    reorderRegexRules: reorderRegexRules,
    validateRegexPattern: validateRegexPattern,
    getRegexRuleEpoch: getRegexRuleEpoch,
    onRegexRulesChanged: onRegexRulesChanged,
    offRegexRulesChanged: offRegexRulesChanged,
    getRegexGlobalCss: getRegexGlobalCss,
    getRegexGlobalCssSync: getRegexGlobalCssSync,
    saveRegexGlobalCss: saveRegexGlobalCss,
    setRegexGlobalCssEnabled: setRegexGlobalCssEnabled,
    bumpRegexGlobalCssRevision: function(scope, reason) {
      var cleanScope = validateScope(scope);
      var nextRev = (Number(_regexGlobalCssRevisions[cleanScope]) || 0) + 1;
      _regexGlobalCssRevisions[cleanScope] = nextRev;
      var mem = _regexGlobalCssMemoryCache[cleanScope];
      emitRegexGlobalCssChanged(cleanScope, reason || 'library_update', true, {
        revision: nextRev,
        enabled: !!(mem && mem.enabled)
      });
      return nextRev;
    },
    getRegexGlobalCssRevision: getRegexGlobalCssRevision,
    onRegexGlobalCssChanged: onRegexGlobalCssChanged,
    offRegexGlobalCssChanged: offRegexGlobalCssChanged
  };
  global.AiWorkspaceRegex = regexApiService;
  global.validateRegexPattern = validateRegexPattern;

  global.AiWorkspaceStorage = {
    MAX_REGEX_GLOBAL_CSS_LEN: MAX_REGEX_GLOBAL_CSS_LEN,
    listRegexRules: listRegexRules,
    getRegexRule: getRegexRule,
    createRegexRule: createRegexRule,
    updateRegexRule: updateRegexRule,
    deleteRegexRule: deleteRegexRule,
    setRegexRuleEnabled: setRegexRuleEnabled,
    setRegexRuleVisibility: setRegexRuleVisibility,
    reorderRegexRules: reorderRegexRules,
    validateRegexPattern: validateRegexPattern,
    getRegexRuleEpoch: getRegexRuleEpoch,
    onRegexRulesChanged: onRegexRulesChanged,
    offRegexRulesChanged: offRegexRulesChanged,
    getRegexGlobalCss: getRegexGlobalCss,
    getRegexGlobalCssSync: getRegexGlobalCssSync,
    saveRegexGlobalCss: saveRegexGlobalCss,
    setRegexGlobalCssEnabled: setRegexGlobalCssEnabled,
    getRegexGlobalCssRevision: getRegexGlobalCssRevision,
    onRegexGlobalCssChanged: onRegexGlobalCssChanged,
    offRegexGlobalCssChanged: offRegexGlobalCssChanged,
    KEYS: KEYS,
    ACCENT_PRESETS: ACCENT_PRESETS,
    MEMORY_CATEGORIES: MEMORY_CATEGORIES,
    MEMORY_SCOPES: MEMORY_SCOPES,
    MEMORY_STRATEGY_PRESETS: MEMORY_STRATEGY_PRESETS,
    MEMORY_SETTING_BOUNDS: MEMORY_SETTING_BOUNDS,
    MAX_CUSTOM_SUMMARY_PROMPT_LENGTH: MAX_CUSTOM_SUMMARY_PROMPT_LENGTH,
    DEFAULT_MEMORY_SETTINGS: DEFAULT_MEMORY_SETTINGS,
    normalizeBaseUrl: normalizeBaseUrl,
    normalizeTemperature: normalizeTemperature,
    isCustomApiComplete: isCustomApiComplete,
    isSummaryApiComplete: isSummaryApiComplete,
    isAuxApiComplete: isAuxApiComplete,
    getProfile: getProfile,
    saveProfile: saveProfile,
    getPersonalization: getPersonalization,
    savePersonalization: savePersonalization,
    getAppearance: getAppearance,
    saveAppearance: saveAppearance,
    getGeneralSettings: getGeneralSettings,
    saveGeneralSettings: saveGeneralSettings,
    listPresets: listPresets,
    getPreset: getPreset,
    getDefaultPreset: getDefaultPreset,
    setDefaultPreset: setDefaultPreset,
    createPreset: createPreset,
    updatePreset: updatePreset,
    duplicatePreset: duplicatePreset,
    deletePreset: deletePreset,
    buildPresetExportJson: buildPresetExportJson,
    parseImportedPromptPayload: parseImportedPromptPayload,
    getCustomApiConfig: getCustomApiConfig,
    saveCustomApiConfig: saveCustomApiConfig,
    clearCustomApiConfig: clearCustomApiConfig,
    getSummaryApiConfig: getSummaryApiConfig,
    getPluginSettings: getPluginSettings,
    savePluginSettings: savePluginSettings,
    saveSummaryApiConfig: saveSummaryApiConfig,
    clearSummaryApiConfig: clearSummaryApiConfig,
    getAuxApiConfig: getAuxApiConfig,
    saveAuxApiConfig: saveAuxApiConfig,
    clearAuxApiConfig: clearAuxApiConfig,
    listApiPresets: listApiPresets,
    saveApiPreset: saveApiPreset,
    deleteApiPreset: deleteApiPreset,
    getSelectedModel: getSelectedModel,
    saveSelectedModel: saveSelectedModel,
    buildPresetSnapshot: buildPresetSnapshot,
    buildUserPresetSnapshot: buildUserPresetSnapshot,
    syncChatsWithUpdatedPreset: syncChatsWithUpdatedPreset,
    syncDreamStoriesWithUpdatedPreset: syncDreamStoriesWithUpdatedPreset,
    generateChatTitle: generateChatTitle,
    generateMessageId: generateMessageId,
    listChats: listChats,
    getChat: getChat,
    createChat: createChat,
    saveChat: saveChat,
    renameChat: renameChat,
    togglePinChat: togglePinChat,
    deleteChat: deleteChat,
    searchChats: searchChats,
    sanitizeMemorySettings: sanitizeMemorySettings,
    getMemorySettings: getMemorySettings,
    saveMemorySettings: saveMemorySettings,
    applyMemoryStrategy: applyMemoryStrategy,
    resetMemorySettingsToDefaults: resetMemorySettingsToDefaults,
    listMemories: listMemories,
    getMemory: getMemory,
    createMemory: createMemory,
    updateMemory: updateMemory,
    deleteMemory: deleteMemory,
    clearAllMemories: clearAllMemories,
    listDeletedMemorySignatures: listDeletedMemorySignatures,
    addDeletedMemorySignature: addDeletedMemorySignature,
    removeDeletedMemorySignatureByContent: removeDeletedMemorySignatureByContent,
    listMemoryTasks: listMemoryTasks,
    saveMemoryTasks: saveMemoryTasks,
    enqueueMemoryTask: enqueueMemoryTask,
    updateMemoryTask: updateMemoryTask,
    clearFinishedMemoryTasks: clearFinishedMemoryTasks,
    listWorldBooks: listWorldBooks,
    listGlobalWorldBooks: listGlobalWorldBooks,
    getWorldBook: getWorldBook,
    createWorldBook: createWorldBook,
    updateWorldBook: updateWorldBook,
    setWorldBookEnabled: setWorldBookEnabled,
    setWorldBookGlobalEnabled: setWorldBookGlobalEnabled,
    deleteWorldBook: deleteWorldBook,
    normalizeWorldBookIdList: normalizeWorldBookIdList,
    resolveEffectiveWorldBooksFromData: resolveEffectiveWorldBooksFromData,
    resolveEffectiveWorldBooksForPreset: resolveEffectiveWorldBooksForPreset,
    buildWorldBookMatchHaystack: buildWorldBookMatchHaystack,
    formatMatchedWorldBookEntries: formatMatchedWorldBookEntries,
    matchWorldBookEntriesFromData: matchWorldBookEntriesFromData,
    matchWorldBookEntries: matchWorldBookEntries,
    normalizeWorldBookKeywords: normalizeWorldBookKeywords,
    createWorldBookEntry: createWorldBookEntry,
    updateWorldBookEntry: updateWorldBookEntry,
    deleteWorldBookEntry: deleteWorldBookEntry,
    buildWorldBookExportFilename: buildWorldBookExportFilename,
    buildWorldBookExportJson: buildWorldBookExportJson,
    parseWorldBookImportJson: parseWorldBookImportJson,
    importWorldBookFromJson: importWorldBookFromJson,
    importWorldBookFromTxt: importWorldBookFromTxt,
    importWorldBookFromDocx: importWorldBookFromDocx,
    importWorldBookFromDoc: importWorldBookFromDoc,
    buildAllWorldBooksZipBlob: buildAllWorldBooksZipBlob,
    buildFullBackupPayload: buildFullBackupPayload,
    buildFullBackupJson: buildFullBackupJson,
    parseFullBackupJson: parseFullBackupJson,
    importBackupFromJson: importBackupFromJson,
    listFavorites: listFavorites,
    isMessageFavorited: isMessageFavorited,
    addFavorite: addFavorite,
    removeFavoriteById: removeFavoriteById,
    removeFavoriteByMessage: removeFavoriteByMessage,
    toggleMessageFavorite: toggleMessageFavorite,
    searchFavorites: searchFavorites,
    syncFavoriteMessageContent: syncFavoriteMessageContent,
    listProjects: listProjects,
    getProject: getProject,
    createProject: createProject,
    updateProject: updateProject,
    renameProject: renameProject,
    togglePinProject: togglePinProject,
    deleteProject: deleteProject,
    listProjectChats: listProjectChats,
    assignChatToProject: assignChatToProject,
    removeChatFromProject: removeChatFromProject,
    listProjectDocuments: listProjectDocuments,
    getProjectDocument: getProjectDocument,
    saveProjectDocument: saveProjectDocument,
    renameProjectDocument: renameProjectDocument,
    deleteProjectDocument: deleteProjectDocument,
    searchProjectDocuments: searchProjectDocuments,
    listProjectDocumentManifest: listProjectDocumentManifest,
    readProjectDocumentSegment: readProjectDocumentSegment,
    chunkProjectDocumentText: chunkProjectDocumentText,
    listGlobalDocuments: listGlobalDocuments,
    getGlobalDocument: getGlobalDocument,
    saveGlobalDocument: saveGlobalDocument,
    renameGlobalDocument: renameGlobalDocument,
    updateGlobalDocumentMeta: updateGlobalDocumentMeta,
    deleteGlobalDocument: deleteGlobalDocument,
    listGlobalTags: listGlobalTags,
    createGlobalTag: createGlobalTag,
    renameGlobalTag: renameGlobalTag,
    deleteGlobalTag: deleteGlobalTag,
    batchUpdateGlobalDocumentTags: batchUpdateGlobalDocumentTags,
    batchDeleteGlobalDocuments: batchDeleteGlobalDocuments,
    classifyFileCategory: classifyFileCategory,
    detectRealFileType: detectRealFileType,
    computeFileHash: computeFileHash,
    archiveChatFileToGlobalLibrary: archiveChatFileToGlobalLibrary,
    getFileAsset: getFileAsset,
    unlinkChatFromGlobalDocs: unlinkChatFromGlobalDocs,
    resolveGlobalLibraryAccess: resolveGlobalLibraryAccess,
    listGlobalDocumentManifest: listGlobalDocumentManifest,
    searchGlobalDocuments: searchGlobalDocuments,
    readGlobalDocumentSegment: readGlobalDocumentSegment,
    listDreamStories: listDreamStories,
    getDreamStory: getDreamStory,
    saveDreamStory: saveDreamStory,
    deleteDreamStory: deleteDreamStory,
    exportDreamStoryData: exportDreamStoryData,
    validateDreamStoryImportPayload: validateDreamStoryImportPayload,
    importDreamStoryData: importDreamStoryData,
    appendDreamStoryShortTermMemory: appendDreamStoryShortTermMemory,
    normalizeDreamPlotThreads: normalizeDreamPlotThreads,
    normalizeDreamShortTermMemories: normalizeDreamShortTermMemories,
    normalizeDreamLongTermMemories: normalizeDreamLongTermMemories,
    normalizeDreamPermanentMemories: normalizeDreamPermanentMemories,
    normalizeDreamReplyLengthConfig: normalizeDreamReplyLengthConfig,
    archiveDreamStoryLongTermMemory: archiveDreamStoryLongTermMemory,
    archiveDreamStoryPermanentMemory: archiveDreamStoryPermanentMemory,
    normalizeLocalDreamAppearanceConfig: normalizeLocalDreamAppearanceConfig,
    exportDreamThemePackage: exportDreamThemePackage,
    validateDreamThemeImportPayload: validateDreamThemeImportPayload,
    saveDreamFontAsset: saveDreamFontAsset,
    getDreamFontAsset: getDreamFontAsset,
    deleteDreamFontAsset: deleteDreamFontAsset,
    isDreamFontAssetReferenced: isDreamFontAssetReferenced,
    deleteDreamFontAssetIfUnreferenced: deleteDreamFontAssetIfUnreferenced,
    deleteDreamFontAssetsByStoryId: deleteDreamFontAssetsByStoryId,
    normalizeDreamFontPresetConfig: normalizeDreamFontPresetConfig,
    applyDreamFontPresetToAppearanceConfig: applyDreamFontPresetToAppearanceConfig,
    listDreamFontPresets: listDreamFontPresets,
    getDreamFontPreset: getDreamFontPreset,
    saveDreamFontPreset: saveDreamFontPreset,
    saveDreamBgAsset: saveDreamBgAsset,
    getDreamBgAsset: getDreamBgAsset,
    deleteDreamBgAsset: deleteDreamBgAsset,
    isDreamBgAssetReferenced: isDreamBgAssetReferenced,
    deleteDreamBgAssetIfUnreferenced: deleteDreamBgAssetIfUnreferenced,
    deleteDreamBgAssetsByStoryId: deleteDreamBgAssetsByStoryId,
    normalizeDreamBgPresetConfig: normalizeDreamBgPresetConfig,
    applyDreamBgPresetToAppearanceConfig: applyDreamBgPresetToAppearanceConfig,
    listDreamBgPresets: listDreamBgPresets,
    getDreamBgPreset: getDreamBgPreset,
    saveDreamBgPreset: saveDreamBgPreset,
    saveDreamAvatarAsset: saveDreamAvatarAsset,
    getDreamAvatarAsset: getDreamAvatarAsset,
    deleteDreamAvatarAsset: deleteDreamAvatarAsset,
    isDreamAvatarAssetReferenced: isDreamAvatarAssetReferenced,
    deleteDreamAvatarAssetIfUnreferenced: deleteDreamAvatarAssetIfUnreferenced,
    deleteDreamAvatarAssetsByStoryId: deleteDreamAvatarAssetsByStoryId,
    normalizeDreamAvatarPresetConfig: normalizeDreamAvatarPresetConfig,
    applyDreamAvatarPresetToAppearanceConfig: applyDreamAvatarPresetToAppearanceConfig,
    listDreamAvatarPresets: listDreamAvatarPresets,
    getDreamAvatarPreset: getDreamAvatarPreset,
    saveDreamAvatarPreset: saveDreamAvatarPreset,
    saveDreamBubbleAsset: saveDreamBubbleAsset,
    getDreamBubbleAsset: getDreamBubbleAsset,
    deleteDreamBubbleAsset: deleteDreamBubbleAsset,
    isDreamBubbleAssetReferenced: isDreamBubbleAssetReferenced,
    deleteDreamBubbleAssetIfUnreferenced: deleteDreamBubbleAssetIfUnreferenced,
    deleteDreamBubbleAssetsByStoryId: deleteDreamBubbleAssetsByStoryId,
    normalizeDreamNineSlicePresetConfig: normalizeDreamNineSlicePresetConfig,
    applyDreamNineSlicePresetToAppearanceConfig: applyDreamNineSlicePresetToAppearanceConfig,
    listDreamNineSlicePresets: listDreamNineSlicePresets,
    getDreamNineSlicePreset: getDreamNineSlicePreset,
    saveDreamNineSlicePreset: saveDreamNineSlicePreset,
    normalizeDreamBubblePresetConfig: normalizeDreamBubblePresetConfig,
    applyDreamBubblePresetToAppearanceConfig: applyDreamBubblePresetToAppearanceConfig,
    listDreamBubblePresets: listDreamBubblePresets,
    getDreamBubblePreset: getDreamBubblePreset,
    saveDreamBubblePreset: saveDreamBubblePreset,
    normalizeDreamCssPresetConfig: normalizeDreamCssPresetConfig,
    applyDreamCssPresetToAppearanceConfig: applyDreamCssPresetToAppearanceConfig,
    listDreamCssPresets: listDreamCssPresets,
    getDreamCssPreset: getDreamCssPreset,
    saveDreamCssPreset: saveDreamCssPreset,
    normalizeDreamThemePresetSections: normalizeDreamThemePresetSections,
    listDreamThemePresets: listDreamThemePresets,
    getDreamThemePreset: getDreamThemePreset,
    saveDreamThemePreset: saveDreamThemePreset,
    getCurrentUserId: getCurrentUserId,
    BUILTIN_DREAM_NARRATIVE_PRESET_ID: BUILTIN_DREAM_NARRATIVE_PRESET_ID,
    DEFAULT_BUILTIN_DREAM_PRESET_PROMPT: DEFAULT_BUILTIN_DREAM_PRESET_PROMPT,
    DREAM_NARRATIVE_PRESET_PROMPT_MAX: DREAM_NARRATIVE_PRESET_PROMPT_MAX,
    getInitialBuiltinDreamNarrativePreset: getInitialBuiltinDreamNarrativePreset,
    getBuiltinDreamNarrativePreset: getBuiltinDreamNarrativePreset,
    getResolvedBuiltinDreamNarrativePreset: getResolvedBuiltinDreamNarrativePreset,
    resetBuiltinDreamNarrativePreset: resetBuiltinDreamNarrativePreset,
    listDreamNarrativePresets: listDreamNarrativePresets,
    getDreamNarrativePreset: getDreamNarrativePreset,
    getDreamStoryActivePresetId: getDreamStoryActivePresetId,
    getDreamStoryActivePreset: getDreamStoryActivePreset,
    setDreamStoryActivePreset: setDreamStoryActivePreset,
    validateDreamNarrativePresetBasicInfo: validateDreamNarrativePresetBasicInfo,
    createDreamNarrativePreset: createDreamNarrativePreset,
    updateDreamNarrativePresetBasicInfo: updateDreamNarrativePresetBasicInfo,
    DREAM_WRITING_STYLE_NAME_MAX: DREAM_WRITING_STYLE_NAME_MAX,
    DREAM_WRITING_STYLE_DESC_MAX: DREAM_WRITING_STYLE_DESC_MAX,
    DREAM_WRITING_STYLE_PROMPT_MAX: DREAM_WRITING_STYLE_PROMPT_MAX,
    DREAM_WRITING_STYLE_INTENSITIES: DREAM_WRITING_STYLE_INTENSITIES.slice(),
    DEFAULT_DREAM_WRITING_STYLE_INTENSITY: DEFAULT_DREAM_WRITING_STYLE_INTENSITY,
    normalizeDreamWritingStyleIntensity: normalizeDreamWritingStyleIntensity,
    normalizeDreamWritingStyleConfig: normalizeDreamWritingStyleConfig,
    validateDreamWritingStyleInput: validateDreamWritingStyleInput,
    listDreamWritingStyles: listDreamWritingStyles,
    createDreamWritingStyle: createDreamWritingStyle,
    updateDreamWritingStyle: updateDreamWritingStyle,
    deleteDreamWritingStyle: deleteDreamWritingStyle,
    resolveDreamStoryActiveWritingStyles: resolveDreamStoryActiveWritingStyles,
    DEFAULT_DREAM_NARRATIVE_STYLE: DEFAULT_DREAM_NARRATIVE_STYLE,
    DREAM_NARRATIVE_STYLE_VALUES: DREAM_NARRATIVE_STYLE_VALUES.slice(),
    getDreamPresetNarrativeStyle: getDreamPresetNarrativeStyle,
    updateDreamNarrativePresetNarrativeStyle: updateDreamNarrativePresetNarrativeStyle,
    DEFAULT_DREAM_STORY_PACING: DEFAULT_DREAM_STORY_PACING,
    DREAM_STORY_PACING_VALUES: DREAM_STORY_PACING_VALUES.slice(),
    getDreamPresetStoryPacing: getDreamPresetStoryPacing,
    updateDreamNarrativePresetStoryPacing: updateDreamNarrativePresetStoryPacing,
    DEFAULT_DREAM_DETAIL_LEVEL: DEFAULT_DREAM_DETAIL_LEVEL,
    DREAM_DETAIL_LEVEL_MIN: DREAM_DETAIL_LEVEL_MIN,
    DREAM_DETAIL_LEVEL_MAX: DREAM_DETAIL_LEVEL_MAX,
    DREAM_DETAIL_LEVEL_STEP: DREAM_DETAIL_LEVEL_STEP,
    getDreamPresetDetailLevel: getDreamPresetDetailLevel,
    updateDreamNarrativePresetDetailLevel: updateDreamNarrativePresetDetailLevel,
    DEFAULT_DREAM_INTERACTION_STYLE: DEFAULT_DREAM_INTERACTION_STYLE,
    DREAM_INTERACTION_STYLE_VALUES: DREAM_INTERACTION_STYLE_VALUES.slice(),
    getDreamPresetInteractionStyle: getDreamPresetInteractionStyle,
    updateDreamNarrativePresetInteractionStyle: updateDreamNarrativePresetInteractionStyle,
    DEFAULT_DREAM_CHAR_ONLY_PLOT: DEFAULT_DREAM_CHAR_ONLY_PLOT,
    normalizeDreamCharOnlyPlot: normalizeDreamCharOnlyPlot,
    getDreamPresetCharOnlyPlot: getDreamPresetCharOnlyPlot,
    updateDreamNarrativePresetCharOnlyPlot: updateDreamNarrativePresetCharOnlyPlot,
    updateDreamNarrativePresetSimpleSettings: updateDreamNarrativePresetSimpleSettings,
    getDreamNarrativePresetModules: getDreamNarrativePresetModules,
    ensureDreamNarrativePresetAdvancedModules: ensureDreamNarrativePresetAdvancedModules,
    setDreamNarrativePresetModuleEnabled: setDreamNarrativePresetModuleEnabled,
    DREAM_PROMPT_MODULE_NAME_MAX: DREAM_PROMPT_MODULE_NAME_MAX,
    DREAM_PROMPT_MODULE_DESC_MAX: DREAM_PROMPT_MODULE_DESC_MAX,
    DREAM_PROMPT_MODULE_CONTENT_MAX: DREAM_PROMPT_MODULE_CONTENT_MAX,
    DREAM_PROMPT_ENTRY_TITLE_MAX: DREAM_PROMPT_ENTRY_TITLE_MAX,
    DREAM_PROMPT_ENTRY_CONTENT_MAX: DREAM_PROMPT_ENTRY_CONTENT_MAX,
    DREAM_PROMPT_MODULE_INJECTION_POSITIONS: DREAM_PROMPT_MODULE_INJECTION_POSITIONS.slice(),
    DEFAULT_DREAM_PROMPT_MODULE_INJECTION_POSITION: DEFAULT_DREAM_PROMPT_MODULE_INJECTION_POSITION,
    getDreamPromptModuleInjectionPosition: getDreamPromptModuleInjectionPosition,
    DREAM_PROMPT_MODULE_PRIORITIES: DREAM_PROMPT_MODULE_PRIORITIES.slice(),
    DEFAULT_DREAM_PROMPT_MODULE_PRIORITY: DEFAULT_DREAM_PROMPT_MODULE_PRIORITY,
    getDreamPromptModulePriority: getDreamPromptModulePriority,
    getDreamPromptEntryInjectionPosition: getDreamPromptEntryInjectionPosition,
    getDreamPromptEntryPriority: getDreamPromptEntryPriority,
    isDreamPromptEntryEnabled: isDreamPromptEntryEnabled,
    isDreamPromptEntryEffective: isDreamPromptEntryEffective,
    getEffectiveDreamPromptEntries: getEffectiveDreamPromptEntries,
    getDreamPromptModuleEntries: getDreamPromptModuleEntries,
    validateDreamPromptModuleInput: validateDreamPromptModuleInput,
    validateDreamPromptEntryInput: validateDreamPromptEntryInput,
    migrateDreamNarrativePresetModuleEntries: migrateDreamNarrativePresetModuleEntries,
    createDreamNarrativePresetModule: createDreamNarrativePresetModule,
    createDreamNarrativePresetModuleEntry: createDreamNarrativePresetModuleEntry,
    updateDreamNarrativePresetModuleEntry: updateDreamNarrativePresetModuleEntry,
    setDreamNarrativePresetModuleEntryEnabled: setDreamNarrativePresetModuleEntryEnabled,
    updateDreamNarrativePresetModuleEntryInjectionPosition: updateDreamNarrativePresetModuleEntryInjectionPosition,
    updateDreamNarrativePresetModuleEntryPriority: updateDreamNarrativePresetModuleEntryPriority,
    updateDreamNarrativePresetModule: updateDreamNarrativePresetModule,
    updateDreamNarrativePresetModuleInjectionPosition: updateDreamNarrativePresetModuleInjectionPosition,
    updateDreamNarrativePresetModulePriority: updateDreamNarrativePresetModulePriority,
    reorderDreamNarrativePresetModules: reorderDreamNarrativePresetModules,
    reorderDreamNarrativePresetModuleEntries: reorderDreamNarrativePresetModuleEntries,
    buildDuplicateDreamPromptEntryTitle: buildDuplicateDreamPromptEntryTitle,
    duplicateDreamNarrativePresetModuleEntry: duplicateDreamNarrativePresetModuleEntry,
    deleteDreamNarrativePresetModuleEntry: deleteDreamNarrativePresetModuleEntry,
    restoreDreamNarrativePresetModuleEntry: restoreDreamNarrativePresetModuleEntry,
    // ===== 知屿主体独立预设存储 API =====
    BUILTIN_ZHIYU_PROMPT_PRESET_ID: BUILTIN_ZHIYU_PROMPT_PRESET_ID,
    ZHIYU_PROMPT_MODULE_NAME_MAX: ZHIYU_PROMPT_MODULE_NAME_MAX,
    ZHIYU_PROMPT_MODULE_DESC_MAX: ZHIYU_PROMPT_MODULE_DESC_MAX,
    ZHIYU_PROMPT_MODULE_CONTENT_MAX: ZHIYU_PROMPT_MODULE_CONTENT_MAX,
    ZHIYU_PROMPT_ENTRY_TITLE_MAX: ZHIYU_PROMPT_ENTRY_TITLE_MAX,
    ZHIYU_PROMPT_ENTRY_CONTENT_MAX: ZHIYU_PROMPT_ENTRY_CONTENT_MAX,
    DEFAULT_ZHIYU_NARRATIVE_STYLE: DEFAULT_ZHIYU_NARRATIVE_STYLE,
    ZHIYU_NARRATIVE_STYLE_VALUES: ZHIYU_NARRATIVE_STYLE_VALUES.slice(),
    DEFAULT_ZHIYU_STORY_PACING: DEFAULT_ZHIYU_STORY_PACING,
    ZHIYU_STORY_PACING_VALUES: ZHIYU_STORY_PACING_VALUES.slice(),
    DEFAULT_ZHIYU_DETAIL_LEVEL: DEFAULT_ZHIYU_DETAIL_LEVEL,
    ZHIYU_PROMPT_DETAIL_LEVEL_MIN: ZHIYU_PROMPT_DETAIL_LEVEL_MIN,
    ZHIYU_PROMPT_DETAIL_LEVEL_MAX: ZHIYU_PROMPT_DETAIL_LEVEL_MAX,
    ZHIYU_PROMPT_DETAIL_LEVEL_STEP: ZHIYU_PROMPT_DETAIL_LEVEL_STEP,
    DEFAULT_ZHIYU_INTERACTION_STYLE: DEFAULT_ZHIYU_INTERACTION_STYLE,
    ZHIYU_INTERACTION_STYLE_VALUES: ZHIYU_INTERACTION_STYLE_VALUES.slice(),
    ZHIYU_PROMPT_INJECTION_POSITIONS: ZHIYU_PROMPT_INJECTION_POSITIONS.slice(),
    DEFAULT_ZHIYU_PROMPT_INJECTION_POSITION: DEFAULT_ZHIYU_PROMPT_INJECTION_POSITION,
    ZHIYU_PROMPT_PRIORITIES: ZHIYU_PROMPT_PRIORITIES.slice(),
    DEFAULT_ZHIYU_PROMPT_PRIORITY: DEFAULT_ZHIYU_PROMPT_PRIORITY,
    getBuiltinZhiyuPromptPreset: getBuiltinZhiyuPromptPreset,
    normalizeZhiyuPromptInjectionPosition: normalizeZhiyuPromptInjectionPosition,
    normalizeZhiyuPromptPriority: normalizeZhiyuPromptPriority,
    normalizeZhiyuPromptSimpleConfig: normalizeZhiyuPromptSimpleConfig,
    normalizeZhiyuPromptEntryRecord: normalizeZhiyuPromptEntryRecord,
    normalizeZhiyuPromptModuleRecord: normalizeZhiyuPromptModuleRecord,
    normalizeZhiyuPromptAdvancedConfig: normalizeZhiyuPromptAdvancedConfig,
    normalizeZhiyuPromptPresetRecord: normalizeZhiyuPromptPresetRecord,
    getZhiyuPresetNarrativeStyle: getZhiyuPresetNarrativeStyle,
    updateZhiyuPromptPresetNarrativeStyle: updateZhiyuPromptPresetNarrativeStyle,
    getZhiyuPresetStoryPacing: getZhiyuPresetStoryPacing,
    updateZhiyuPromptPresetStoryPacing: updateZhiyuPromptPresetStoryPacing,
    getZhiyuPresetDetailLevel: getZhiyuPresetDetailLevel,
    updateZhiyuPromptPresetDetailLevel: updateZhiyuPromptPresetDetailLevel,
    getZhiyuPresetInteractionStyle: getZhiyuPresetInteractionStyle,
    updateZhiyuPromptPresetInteractionStyle: updateZhiyuPromptPresetInteractionStyle,
    updateZhiyuPromptPresetSimpleSettings: updateZhiyuPromptPresetSimpleSettings,
    getZhiyuPromptPresetModules: getZhiyuPromptPresetModules,
    ensureZhiyuPromptPresetAdvancedModules: ensureZhiyuPromptPresetAdvancedModules,
    setZhiyuPromptPresetModuleEnabled: setZhiyuPromptPresetModuleEnabled,
    getZhiyuPromptModuleInjectionPosition: getZhiyuPromptModuleInjectionPosition,
    getZhiyuPromptModulePriority: getZhiyuPromptModulePriority,
    getZhiyuPromptEntryInjectionPosition: getZhiyuPromptEntryInjectionPosition,
    getZhiyuPromptEntryPriority: getZhiyuPromptEntryPriority,
    isZhiyuPromptEntryEnabled: isZhiyuPromptEntryEnabled,
    isZhiyuPromptEntryEffective: isZhiyuPromptEntryEffective,
    getEffectiveZhiyuPromptEntries: getEffectiveZhiyuPromptEntries,
    getZhiyuPromptModuleEntries: getZhiyuPromptModuleEntries,
    validateZhiyuPromptModuleInput: validateZhiyuPromptModuleInput,
    validateZhiyuPromptEntryInput: validateZhiyuPromptEntryInput,
    migrateZhiyuPromptPresetModuleEntries: migrateZhiyuPromptPresetModuleEntries,
    createZhiyuPromptPresetModule: createZhiyuPromptPresetModule,
    updateZhiyuPromptPresetModule: updateZhiyuPromptPresetModule,
    updateZhiyuPromptPresetModuleInjectionPosition: updateZhiyuPromptPresetModuleInjectionPosition,
    updateZhiyuPromptPresetModulePriority: updateZhiyuPromptPresetModulePriority,
    reorderZhiyuPromptPresetModules: reorderZhiyuPromptPresetModules,
    createZhiyuPromptPresetModuleEntry: createZhiyuPromptPresetModuleEntry,
    updateZhiyuPromptPresetModuleEntry: updateZhiyuPromptPresetModuleEntry,
    setZhiyuPromptPresetModuleEntryEnabled: setZhiyuPromptPresetModuleEntryEnabled,
    updateZhiyuPromptPresetModuleEntryInjectionPosition: updateZhiyuPromptPresetModuleEntryInjectionPosition,
    updateZhiyuPromptPresetModuleEntryPriority: updateZhiyuPromptPresetModuleEntryPriority,
    reorderZhiyuPromptPresetModuleEntries: reorderZhiyuPromptPresetModuleEntries,
    buildDuplicateZhiyuPromptEntryTitle: buildDuplicateZhiyuPromptEntryTitle,
    duplicateZhiyuPromptPresetModuleEntry: duplicateZhiyuPromptPresetModuleEntry,
    deleteZhiyuPromptPresetModuleEntry: deleteZhiyuPromptPresetModuleEntry,
    restoreZhiyuPromptPresetModuleEntry: restoreZhiyuPromptPresetModuleEntry,
    getZhiyuActivePromptPresetId: getZhiyuActivePromptPresetId,
    setZhiyuActivePromptPresetId: setZhiyuActivePromptPresetId,
    validateZhiyuPromptPresetBasicInfo: validateZhiyuPromptPresetBasicInfo,
    createZhiyuPromptPreset: createZhiyuPromptPreset,
    updateZhiyuPromptPresetBasicInfo: updateZhiyuPromptPresetBasicInfo,
    listZhiyuPromptPresets: listZhiyuPromptPresets,
    getZhiyuPromptPreset: getZhiyuPromptPreset
  };

  // ===== 织梦（Dream Weave）独立故事存档存储实现（与原聊天及记忆完全隔离） =====
  var DREAM_SHORT_TERM_MEMORY_MAX = 10;

  function generateDreamStoryId() {
    return 'dream_story_' + Date.now() + '_' + Math.random().toString(36).slice(2, 7);
  }

  function normalizeDreamPlotThreads(list) {
    if (!Array.isArray(list)) return [];
    var out = [];
    var seen = {};
    var now = Date.now();
    for (var i = 0; i < list.length; i++) {
      var item = list[i];
      if (!item || typeof item !== 'object') continue;
      var title = String(item.title || item.name || '').trim().slice(0, 60);
      var description = String(item.description || item.content || '').trim().slice(0, 260);
      if (!title && !description) continue;
      if (!title) title = description.slice(0, 24);
      var dedupKey = (title + '|' + description).replace(/\s+/g, '').toLowerCase();
      if (seen[dedupKey]) continue;
      seen[dedupKey] = true;
      var status = String(item.status || 'unresolved').trim().toLowerCase();
      if (status !== 'resolved' && status !== 'in_progress') status = 'unresolved';
      out.push({
        id: String(item.id || ('dream_thread_' + now + '_' + i)).trim(),
        title: title,
        description: description,
        status: status,
        kind: String(item.kind || 'foreshadowing').trim() || 'foreshadowing',
        sourceMessageId: String(item.sourceMessageId || '').trim(),
        resolvedByMessageId: String(item.resolvedByMessageId || '').trim(),
        createdAt: Number(item.createdAt) || now,
        updatedAt: Number(item.updatedAt) || now
      });
    }
    return out;
  }

  function normalizeDreamShortTermMemories(rawList) {
    if (!Array.isArray(rawList)) return [];
    var now = Date.now();
    var valid = [];
    for (var i = 0; i < rawList.length; i++) {
      var item = rawList[i];
      var text = '';
      var id = '';
      var createdAt = now;
      var sourceMessageId = '';
      if (typeof item === 'string') {
        text = item.trim();
      } else if (item && typeof item === 'object') {
        text = String(item.content || item.text || '').trim();
        id = String(item.id || '').trim();
        createdAt = Number(item.createdAt) || now;
        sourceMessageId = String(item.sourceMessageId || '').trim();
      }
      if (!text) continue;
      var validItem = {
        id: id || ('dream_stm_' + now + '_' + i),
        content: text,
        createdAt: createdAt
      };
      if (sourceMessageId) {
        validItem.sourceMessageId = sourceMessageId;
      }
      valid.push(validItem);
    }
    if (valid.length > DREAM_SHORT_TERM_MEMORY_MAX) {
      valid = valid.slice(valid.length - DREAM_SHORT_TERM_MEMORY_MAX);
    }
    return valid.map(function(entry, idx) {
      var out = {
        index: idx + 1,
        id: entry.id,
        content: entry.content,
        createdAt: entry.createdAt
      };
      if (entry.sourceMessageId) {
        out.sourceMessageId = entry.sourceMessageId;
      }
      return out;
    });
  }

  function normalizeDreamLongTermMemories(rawList) {
    if (!Array.isArray(rawList)) return [];
    var now = Date.now();
    var valid = [];
    for (var i = 0; i < rawList.length; i++) {
      var item = rawList[i];
      var text = '';
      var id = '';
      var createdAt = now;
      var sourceCount = 10;
      var archived = false;
      var archivedGroupIndex = 0;
      var archivedAt = 0;
      if (typeof item === 'string') {
        text = item.trim();
      } else if (item && typeof item === 'object') {
        text = String(item.content || item.text || item.summary || '').trim();
        id = String(item.id || '').trim();
        createdAt = Number(item.createdAt) || now;
        sourceCount = Number(item.sourceCount) || 10;
        archived = Boolean(item.archived);
        archivedGroupIndex = Number(item.archivedGroupIndex) || 0;
        archivedAt = Number(item.archivedAt) || 0;
      }
      if (!text) continue;
      valid.push({
        id: id || ('dream_ltm_' + now + '_' + i),
        content: text,
        sourceCount: sourceCount,
        archived: archived,
        archivedGroupIndex: archivedGroupIndex,
        archivedAt: archivedAt,
        createdAt: createdAt
      });
    }
    return valid.map(function(entry, idx) {
      var volNum = idx + 1;
      return {
        volumeIndex: volNum,
        volumeLabel: '第' + volNum + '卷',
        id: entry.id,
        content: entry.content,
        sourceCount: entry.sourceCount,
        archived: Boolean(entry.archived),
        archivedGroupIndex: Number(entry.archivedGroupIndex) || 0,
        archivedAt: Number(entry.archivedAt) || 0,
        createdAt: entry.createdAt
      };
    });
  }

  function normalizeDreamPermanentMemories(rawList) {
    if (!Array.isArray(rawList)) return [];
    var now = Date.now();
    var valid = [];
    var seenVolumeKeys = {};
    for (var i = 0; i < rawList.length; i++) {
      var item = rawList[i];
      var text = '';
      var id = '';
      var createdAt = now;
      var sourceCount = 10;
      var sourceVolumeIds = [];
      var sourceVolumeIndices = [];
      if (typeof item === 'string') {
        text = item.trim();
      } else if (item && typeof item === 'object') {
        text = String(item.content || item.text || item.summary || '').trim();
        id = String(item.id || '').trim();
        createdAt = Number(item.createdAt) || now;
        sourceCount = Number(item.sourceCount) || 10;
        if (Array.isArray(item.sourceVolumeIds)) {
          sourceVolumeIds = item.sourceVolumeIds.map(function(v) { return String(v || '').trim(); }).filter(Boolean);
        }
        if (Array.isArray(item.sourceVolumeIndices)) {
          sourceVolumeIndices = item.sourceVolumeIndices.map(function(n) { return Number(n) || 0; }).filter(function(n) { return n > 0; });
        }
      }
      if (!text) continue;
      var dedupeKey = sourceVolumeIndices.length > 0
        ? ('idx:' + sourceVolumeIndices.join(','))
        : (sourceVolumeIds.length > 0 ? ('id:' + sourceVolumeIds.join(',')) : '');
      if (dedupeKey && seenVolumeKeys[dedupeKey]) {
        continue;
      }
      if (dedupeKey) {
        seenVolumeKeys[dedupeKey] = true;
      }
      valid.push({
        id: id || ('dream_pm_' + now + '_' + i),
        content: text,
        sourceCount: sourceCount,
        sourceVolumeIds: sourceVolumeIds,
        sourceVolumeIndices: sourceVolumeIndices,
        createdAt: createdAt
      });
    }
    return valid.map(function(entry, idx) {
      var groupNum = idx + 1;
      return {
        groupIndex: groupNum,
        groupLabel: '第' + groupNum + '组',
        id: entry.id,
        content: entry.content,
        sourceCount: entry.sourceCount,
        sourceVolumeIds: entry.sourceVolumeIds,
        sourceVolumeIndices: entry.sourceVolumeIndices,
        createdAt: entry.createdAt
      };
    });
  }

  function normalizeDreamReplyLengthConfig(raw) {
    var src = raw && typeof raw === 'object' ? raw : {};
    var mode = String(src.mode || 'medium-long').trim();
    if (mode !== 'medium' && mode !== 'medium-long' && mode !== 'long' && mode !== 'custom') {
      mode = 'medium-long';
    }
    var customMin = Math.round(Number(src.customMinChars != null ? src.customMinChars : src.minChars) || 800);
    var customMax = Math.round(Number(src.customMaxChars != null ? src.customMaxChars : src.maxChars) || 1500);
    customMin = Math.max(100, Math.min(5000, customMin));
    customMax = Math.max(customMin, Math.min(6000, customMax));

    var minChars = 1000;
    var maxChars = 1600;
    var label = '中长篇';
    if (mode === 'medium') {
      minChars = 600;
      maxChars = 1000;
      label = '中篇';
    } else if (mode === 'medium-long') {
      minChars = 1000;
      maxChars = 1600;
      label = '中长篇';
    } else if (mode === 'long') {
      minChars = 1600;
      maxChars = 2500;
      label = '长篇';
    } else if (mode === 'custom') {
      minChars = customMin;
      maxChars = customMax;
      label = '自定义';
    }

    return {
      mode: mode,
      minChars: minChars,
      maxChars: maxChars,
      customMinChars: customMin,
      customMaxChars: customMax,
      label: label,
      rangeText: minChars + '～' + maxChars + '字'
    };
  }

  async function allocateNextDreamStoryNumber() {
    var current = Number(await dbGetConfig(KEYS.DREAM_STORY_COUNTER)) || 0;
    var next = current + 1;
    await dbPutConfig(KEYS.DREAM_STORY_COUNTER, next);
    return next;
  }

  function normalizeDreamStoryRecord(raw, forcedId) {
    var src = raw && typeof raw === 'object' ? raw : {};
    var now = Date.now();
    var id = String(forcedId || src.id || generateDreamStoryId()).trim() || generateDreamStoryId();
    var storyNumber = Number(src.storyNumber) > 0 ? Number(src.storyNumber) : 0;
    var rawMsgs = Array.isArray(src.messages) ? src.messages : [];
    var messages = [];
    for (var i = 0; i < rawMsgs.length; i++) {
      var m = rawMsgs[i];
      if (!m || (m.role !== 'user' && m.role !== 'assistant')) continue;
      var msgItem = {
        id: String(m.id || ('dream_msg_' + now + '_' + i)),
        role: m.role,
        content: String(m.content || ''),
        model: m.model ? String(m.model) : '',
        error: m.error ? String(m.error) : '',
        aborted: !!m.aborted,
        createdAt: Number(m.createdAt) || now
      };
      if (m.editedAt) {
        msgItem.editedAt = Number(m.editedAt) || now;
      }
      if (m.quote && typeof m.quote === 'object' && m.quote.content) {
        msgItem.quote = {
          id: String(m.quote.id || ''),
          role: m.quote.role === 'assistant' ? 'assistant' : 'user',
          content: String(m.quote.content || '')
        };
      }
      if (m.translations && typeof m.translations === 'object') {
        msgItem.translations = deepClone(m.translations);
      }
      messages.push(msgItem);
    }
    var presetSnapshot = (src.presetSnapshot && typeof src.presetSnapshot === 'object')
      ? deepClone(src.presetSnapshot)
      : ((src.preset && typeof src.preset === 'object') ? deepClone(src.preset) : null);
    var sourcePresetId = String(src.sourcePresetId || src.presetId || (presetSnapshot && presetSnapshot.id) || '').trim();
    var sourceChatId = String(src.sourceChatId || src.chatId || '').trim();
    var presetRoleName = (presetSnapshot && presetSnapshot.name) ? String(presetSnapshot.name).trim() : '';
    var roleName = String(src.roleName || presetRoleName || src.chatTitle || '未命名角色').trim() || '未命名角色';
    var chatTitle = String(src.chatTitle || roleName).trim() || roleName;
    var ifStorySetting = String(src.ifStorySetting || '').trim();
    var storyTitle = String(src.storyTitle || '').trim();
    if (!storyTitle) {
      var firstLine = ifStorySetting.split(/\r?\n/)[0].trim();
      storyTitle = firstLine
        ? (firstLine.length > 18 ? firstLine.slice(0, 18) + '…' : firstLine)
        : ('平行世界 · ' + roleName);
    }
    var replyLengthConfig = normalizeDreamReplyLengthConfig(src.replyLengthConfig);
    var shortTermMemories = normalizeDreamShortTermMemories(src.shortTermMemories);
    var permanentMemories = normalizeDreamPermanentMemories(src.permanentMemories);
    var longTermMemories = normalizeDreamLongTermMemories(src.longTermMemories);

    if (permanentMemories.length > 0 && longTermMemories.length > 0) {
      var archivedByVolId = {};
      var archivedByVolIdx = {};
      for (var p = 0; p < permanentMemories.length; p++) {
        var pm = permanentMemories[p];
        var gIdx = pm.groupIndex || (p + 1);
        for (var vi = 0; vi < pm.sourceVolumeIds.length; vi++) {
          archivedByVolId[pm.sourceVolumeIds[vi]] = gIdx;
        }
        for (var vn = 0; vn < pm.sourceVolumeIndices.length; vn++) {
          archivedByVolIdx[pm.sourceVolumeIndices[vn]] = gIdx;
        }
      }
      longTermMemories = longTermMemories.map(function(vol) {
        var matchedGroup = archivedByVolId[vol.id] || archivedByVolIdx[vol.volumeIndex] || vol.archivedGroupIndex || 0;
        if (matchedGroup > 0 || vol.archived) {
          return Object.assign({}, vol, {
            archived: true,
            archivedGroupIndex: matchedGroup || vol.archivedGroupIndex || 1,
            archivedAt: vol.archivedAt || now
          });
        }
        return vol;
      });
    }

    var promptConfig = (src.promptConfig && typeof src.promptConfig === 'object') ? deepClone(src.promptConfig) : null;
    var writingStyleConfig = normalizeDreamWritingStyleConfig(src.writingStyleConfig, replyLengthConfig);
    var appearanceConfig = normalizeLocalDreamAppearanceConfig(src.appearanceConfig);
    var dreamPresetId = String(src.dreamPresetId || '').trim() || BUILTIN_DREAM_NARRATIVE_PRESET_ID;

    var hasUserPresetIdField = Object.prototype.hasOwnProperty.call(src, 'userPresetId') && src.userPresetId !== undefined;
    var hasUserPresetSnapshotField = Object.prototype.hasOwnProperty.call(src, 'userPresetSnapshot') && src.userPresetSnapshot !== undefined;
    var normalizedUserPresetSnapshot = (hasUserPresetSnapshotField && src.userPresetSnapshot && typeof src.userPresetSnapshot === 'object')
      ? buildUserPresetSnapshot(src.userPresetSnapshot)
      : null;
    var normalizedUserPresetId = hasUserPresetIdField
      ? String(src.userPresetId || '').trim()
      : (normalizedUserPresetSnapshot && normalizedUserPresetSnapshot.id ? String(normalizedUserPresetSnapshot.id).trim() : '');

    var record = {
      id: id,
      storyNumber: storyNumber,
      sourcePresetId: sourcePresetId,
      presetId: sourcePresetId,
      dreamPresetId: dreamPresetId,
      sourceChatId: sourceChatId,
      chatId: sourceChatId,
      chatTitle: chatTitle,
      roleName: roleName,
      presetSnapshot: presetSnapshot,
      preset: presetSnapshot,
      projectId: String(src.projectId || '').trim(),
      modelOverride: String(src.modelOverride || '').trim(),
      storyTitle: storyTitle,
      ifStorySetting: ifStorySetting,
      replyLengthConfig: replyLengthConfig,
      promptConfig: promptConfig,
      writingStyleConfig: writingStyleConfig,
      appearanceConfig: appearanceConfig,
      messages: messages,
      shortTermMemories: shortTermMemories,
      longTermMemories: longTermMemories,
      permanentMemories: permanentMemories,
      createdAt: Number(src.createdAt) || now,
      updatedAt: Number(src.updatedAt) || now
    };
    if (hasUserPresetIdField || normalizedUserPresetSnapshot) {
      record.userPresetId = normalizedUserPresetId;
    }
    if (hasUserPresetSnapshotField || normalizedUserPresetSnapshot) {
      record.userPresetSnapshot = normalizedUserPresetSnapshot;
    }
    if (Array.isArray(src.plotThreads)) {
      record.plotThreads = normalizeDreamPlotThreads(src.plotThreads);
    }
    return record;
  }

  async function listDreamStoryIds() {
    var ids = await dbGetConfig(KEYS.DREAM_STORY_IDS);
    if (!Array.isArray(ids)) return [];
    var seen = {};
    var out = [];
    for (var i = 0; i < ids.length; i++) {
      var sid = String(ids[i] || '').trim();
      if (!sid || seen[sid]) continue;
      seen[sid] = true;
      out.push(sid);
    }
    return out;
  }

  async function getDreamStory(storyId) {
    var sid = String(storyId || '').trim();
    if (!sid) return null;
    var saved = await dbGetConfig(KEYS.DREAM_STORY_PREFIX + sid);
    if (!saved || typeof saved !== 'object') return null;
    return normalizeDreamStoryRecord(saved, sid);
  }

  async function listDreamStories() {
    var ids = await listDreamStoryIds();
    var list = [];
    for (var i = 0; i < ids.length; i++) {
      var item = await getDreamStory(ids[i]);
      if (item) list.push(item);
    }

    // Backfill any missing storyNumbers chronologically (by createdAt ascending)
    var unnumbered = list.filter(function(st) { return !st || !st.storyNumber || Number(st.storyNumber) <= 0; });
    if (unnumbered.length > 0) {
      list.sort(function(a, b) {
        return (Number(a.createdAt) || 0) - (Number(b.createdAt) || 0);
      });
      var currentMax = Number(await dbGetConfig(KEYS.DREAM_STORY_COUNTER)) || 0;
      var nextNum = currentMax;
      for (var k = 0; k < list.length; k++) {
        if (Number(list[k].storyNumber) > nextNum) {
          nextNum = Number(list[k].storyNumber);
        }
      }
      for (var j = 0; j < list.length; j++) {
        if (!list[j].storyNumber || Number(list[j].storyNumber) <= 0) {
          nextNum++;
          list[j].storyNumber = nextNum;
          await dbPutConfig(KEYS.DREAM_STORY_PREFIX + list[j].id, list[j]);
        }
      }
      if (nextNum > currentMax) {
        await dbPutConfig(KEYS.DREAM_STORY_COUNTER, nextNum);
      }
    }

    list.sort(function(a, b) {
      return (Number(b.updatedAt) || 0) - (Number(a.updatedAt) || 0);
    });
    return list;
  }

  async function saveDreamStory(patch) {
    var src = patch && typeof patch === 'object' ? patch : {};
    var sid = String(src.id || '').trim();
    var existing = sid ? await getDreamStory(sid) : null;
    var now = Date.now();

    var storyNumber = Number(src.storyNumber || (existing && existing.storyNumber)) || 0;
    if (!storyNumber) {
      storyNumber = await allocateNextDreamStoryNumber();
    }

    var merged = Object.assign({}, existing || {}, src, {
      id: sid || (existing && existing.id) || generateDreamStoryId(),
      storyNumber: storyNumber,
      createdAt: (existing && existing.createdAt) || Number(src.createdAt) || now,
      updatedAt: now
    });
    var normalized = normalizeDreamStoryRecord(merged, merged.id);
    var oldFontAssetId = existing && existing.appearanceConfig && existing.appearanceConfig.fontAssetId
      ? String(existing.appearanceConfig.fontAssetId).trim()
      : '';
    var newFontAssetId = normalized.appearanceConfig && normalized.appearanceConfig.fontAssetId
      ? String(normalized.appearanceConfig.fontAssetId).trim()
      : '';
    if (oldFontAssetId && oldFontAssetId !== newFontAssetId) {
      try {
        await deleteDreamFontAssetIfUnreferenced(oldFontAssetId, { excludeStoryId: normalized.id });
      } catch (_) {}
    }
    var oldUserAvatarAssetId = existing && existing.appearanceConfig && existing.appearanceConfig.userAvatarAssetId
      ? String(existing.appearanceConfig.userAvatarAssetId).trim()
      : '';
    var newUserAvatarAssetId = normalized.appearanceConfig && normalized.appearanceConfig.userAvatarAssetId
      ? String(normalized.appearanceConfig.userAvatarAssetId).trim()
      : '';
    var oldAiAvatarAssetId = existing && existing.appearanceConfig && existing.appearanceConfig.aiAvatarAssetId
      ? String(existing.appearanceConfig.aiAvatarAssetId).trim()
      : '';
    var newAiAvatarAssetId = normalized.appearanceConfig && normalized.appearanceConfig.aiAvatarAssetId
      ? String(normalized.appearanceConfig.aiAvatarAssetId).trim()
      : '';
    if (oldUserAvatarAssetId && oldUserAvatarAssetId !== newUserAvatarAssetId && oldUserAvatarAssetId !== newAiAvatarAssetId) {
      try {
        await deleteDreamAvatarAssetIfUnreferenced(oldUserAvatarAssetId, { excludeStoryId: normalized.id });
      } catch (_) {}
    }
    if (oldAiAvatarAssetId && oldAiAvatarAssetId !== newAiAvatarAssetId && oldAiAvatarAssetId !== newUserAvatarAssetId) {
      try {
        await deleteDreamAvatarAssetIfUnreferenced(oldAiAvatarAssetId, { excludeStoryId: normalized.id });
      } catch (_) {}
    }
    var oldBubbleAssetIds = collectStoryBubbleAssetIds(existing);
    var newBubbleAssetIds = collectStoryBubbleAssetIds(normalized);
    var newBubbleSet = {};
    newBubbleAssetIds.forEach(function(id) {
      if (id) newBubbleSet[id] = true;
    });
    for (var bi = 0; bi < oldBubbleAssetIds.length; bi++) {
      var oldBid = oldBubbleAssetIds[bi];
      if (oldBid && !newBubbleSet[oldBid]) {
        try {
          await deleteDreamBubbleAssetIfUnreferenced(oldBid, normalized.id);
        } catch (_) {}
      }
    }
    var oldBgAssetId = existing && existing.appearanceConfig && existing.appearanceConfig.backgroundImageAssetId
      ? String(existing.appearanceConfig.backgroundImageAssetId).trim()
      : '';
    var newBgAssetId = normalized.appearanceConfig && normalized.appearanceConfig.backgroundImageAssetId
      ? String(normalized.appearanceConfig.backgroundImageAssetId).trim()
      : '';
    if (oldBgAssetId && oldBgAssetId !== newBgAssetId) {
      try {
        await deleteDreamBgAssetIfUnreferenced(oldBgAssetId, { excludeStoryId: normalized.id });
      } catch (_) {}
    }
    await dbPutConfig(KEYS.DREAM_STORY_PREFIX + normalized.id, normalized);
    var ids = await listDreamStoryIds();
    if (ids.indexOf(normalized.id) === -1) {
      ids.unshift(normalized.id);
      await dbPutConfig(KEYS.DREAM_STORY_IDS, ids);
    }
    return normalized;
  }

  var _dreamFontMemoryFallback = {};
  var _dreamAvatarMemoryFallback = {};
  var _dreamBgMemoryFallback = {};

  function generateDreamFontAssetId(storyId) {
    var cleanSid = String(storyId || 'story').replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 24) || 'story';
    return 'dream_font_' + cleanSid + '_' + Date.now() + '_' + Math.random().toString(36).slice(2, 7);
  }

  function generateDreamAvatarAssetId(storyId, role) {
    var cleanSid = String(storyId || 'story').replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 24) || 'story';
    var cleanRole = role === 'ai' ? 'ai' : 'user';
    return 'dream_avatar_' + cleanRole + '_' + cleanSid + '_' + Date.now() + '_' + Math.random().toString(36).slice(2, 7);
  }

  async function saveDreamAvatarAsset(params) {
    var p = params && typeof params === 'object' ? params : {};
    var storyId = String(p.storyId || '').trim();
    var role = String(p.role || 'user').toLowerCase() === 'ai' ? 'ai' : 'user';
    var avatarId = String(p.id || '').trim() || generateDreamAvatarAssetId(storyId, role);
    var fileName = cleanDreamAppearanceString(p.fileName || p.originalName, role === 'ai' ? 'AI头像图片' : '用户头像图片');
    var mimeType = cleanDreamAppearanceString(p.mimeType, 'image/png');
    var dataUrl = String(p.dataUrl || '').trim();
    var now = Date.now();

    var assetRecord = {
      id: avatarId,
      storyId: storyId,
      role: role,
      fileName: fileName,
      mimeType: mimeType,
      size: Number(p.size) || dataUrl.length,
      dataUrl: dataUrl,
      createdAt: now,
      updatedAt: now
    };

    _dreamAvatarMemoryFallback[avatarId] = assetRecord;

    // 本地头像资源沿用 IndexedDB (db.config) 存储，禁止将图片 Base64 直接写入 localStorage
    var dbRef = await waitForConfigDB(1200);
    if (dbRef && dbRef.config) {
      var key = KEYS.DREAM_AVATAR_ASSET_PREFIX + avatarId;
      var op = function() {
        return dbRef.config.put({ key: key, value: assetRecord });
      };
      if (typeof global.runWanWanDBIdempotentWrite === 'function') {
        await global.runWanWanDBIdempotentWrite(op);
      } else {
        await op();
      }
    }

    var avatarIndex = (await dbGetConfig(KEYS.DREAM_AVATAR_INDEX)) || {};
    if (typeof avatarIndex !== 'object' || Array.isArray(avatarIndex)) {
      avatarIndex = {};
    }
    avatarIndex[avatarId] = {
      id: avatarId,
      storyId: storyId,
      role: role,
      fileName: fileName,
      mimeType: mimeType,
      size: assetRecord.size,
      createdAt: now
    };
    await dbPutConfig(KEYS.DREAM_AVATAR_INDEX, avatarIndex);

    return deepClone(assetRecord);
  }

  async function getDreamAvatarAsset(avatarAssetId) {
    var aid = String(avatarAssetId || '').trim();
    if (!aid) return null;
    if (_dreamAvatarMemoryFallback[aid] && _dreamAvatarMemoryFallback[aid].dataUrl) {
      return deepClone(_dreamAvatarMemoryFallback[aid]);
    }
    var dbRef = await waitForConfigDB(1000);
    if (dbRef && dbRef.config) {
      try {
        var key = KEYS.DREAM_AVATAR_ASSET_PREFIX + aid;
        var op = function() { return dbRef.config.get(key); };
        var row = typeof global.runWanWanDBRead === 'function'
          ? await global.runWanWanDBRead(op)
          : await op();
        if (row && row.value && row.value.dataUrl) {
          _dreamAvatarMemoryFallback[aid] = row.value;
          return deepClone(row.value);
        }
      } catch (err) {
        console.warn('[AiWorkspaceStorage] getDreamAvatarAsset error:', aid, err);
      }
    }
    return null;
  }

  async function deleteDreamAvatarAsset(avatarAssetId) {
    var aid = String(avatarAssetId || '').trim();
    if (!aid) return false;
    delete _dreamAvatarMemoryFallback[aid];
    var dbRef = await waitForConfigDB(1000);
    if (dbRef && dbRef.config) {
      try {
        var key = KEYS.DREAM_AVATAR_ASSET_PREFIX + aid;
        var op = function() { return dbRef.config.delete(key); };
        if (typeof global.runWanWanDBIdempotentWrite === 'function') {
          await global.runWanWanDBIdempotentWrite(op);
        } else {
          await op();
        }
      } catch (_) {}
    }
    try {
      var avatarIndex = await dbGetConfig(KEYS.DREAM_AVATAR_INDEX);
      if (avatarIndex && typeof avatarIndex === 'object' && avatarIndex[aid]) {
        delete avatarIndex[aid];
        await dbPutConfig(KEYS.DREAM_AVATAR_INDEX, avatarIndex);
      }
    } catch (_) {}
    return true;
  }

  async function readDreamAvatarPresetKey(key) {
    var dbRef = await waitForConfigDB(800);
    if (dbRef && dbRef.config) {
      try {
        var op = function() { return dbRef.config.get(key); };
        var row = typeof global.runWanWanDBRead === 'function'
          ? await global.runWanWanDBRead(op)
          : await op();
        if (row && row.value !== undefined) {
          return deepClone(row.value);
        }
        return undefined;
      } catch (err) {
        console.warn('[AiWorkspaceStorage] readDreamAvatarPresetKey fallback:', key, err);
      }
    }
    return dbGetConfig(key);
  }

  async function writeDreamAvatarPresetKey(key, value) {
    var payload = deepClone(value);
    var dbRef = await waitForConfigDB(1200);
    if (dbRef && dbRef.config) {
      var op = function() {
        return dbRef.config.put({ key: key, value: payload });
      };
      if (typeof global.runWanWanDBIdempotentWrite === 'function') {
        await global.runWanWanDBIdempotentWrite(op);
      } else {
        await op();
      }
      return payload;
    }
    return dbPutConfig(key, payload);
  }

  async function isDreamAvatarAssetReferenced(avatarAssetId, options) {
    var aid = String(avatarAssetId || '').trim();
    if (!aid) return false;
    var opts = options && typeof options === 'object' ? options : {};
    var excludeSid = String(opts.excludeStoryId || '').trim();
    var excludePid = String(opts.excludePresetId || '').trim();

    try {
      var storyIds = await listDreamStoryIds();
      for (var i = 0; i < storyIds.length; i++) {
        var sid = String(storyIds[i] || '').trim();
        if (!sid || (excludeSid && sid === excludeSid)) continue;
        var st = null;
        try {
          st = await dbGetConfig(KEYS.DREAM_STORY_PREFIX + sid);
        } catch (_) {}
        var stApp = st && st.appearanceConfig && typeof st.appearanceConfig === 'object'
          ? st.appearanceConfig
          : null;
        if (!stApp) continue;
        var stUserAid = stApp.userAvatarAssetId ? String(stApp.userAvatarAssetId).trim() : '';
        var stAiAid = stApp.aiAvatarAssetId ? String(stApp.aiAvatarAssetId).trim() : '';
        if (stUserAid === aid || stAiAid === aid) {
          return true;
        }
      }
    } catch (_) {}

    try {
      var presetIds = await readDreamAvatarPresetKey(KEYS.DREAM_AVATAR_PRESET_IDS);
      if (Array.isArray(presetIds)) {
        for (var j = 0; j < presetIds.length; j++) {
          var pid = String(presetIds[j] || '').trim();
          if (!pid || (excludePid && pid === excludePid)) continue;
          var rawPreset = null;
          try {
            rawPreset = await readDreamAvatarPresetKey(KEYS.DREAM_AVATAR_PRESET_PREFIX + pid);
          } catch (_) {}
          var pCfg = rawPreset && rawPreset.config && typeof rawPreset.config === 'object'
            ? rawPreset.config
            : rawPreset;
          if (!pCfg) continue;
          var pUserAid = pCfg.userAvatarAssetId ? String(pCfg.userAvatarAssetId).trim() : '';
          var pAiAid = pCfg.aiAvatarAssetId ? String(pCfg.aiAvatarAssetId).trim() : '';
          if (pUserAid === aid || pAiAid === aid) {
            return true;
          }
        }
      }
    } catch (_) {}

    if (await isAssetReferencedByDreamThemePresets('avatar', aid, opts.excludeThemePresetId)) {
      return true;
    }

    return false;
  }

  async function deleteDreamAvatarAssetIfUnreferenced(avatarAssetId, options) {
    var aid = String(avatarAssetId || '').trim();
    if (!aid) return false;
    var stillUsed = await isDreamAvatarAssetReferenced(aid, options);
    if (stillUsed) return false;
    return deleteDreamAvatarAsset(aid);
  }

  async function deleteDreamAvatarAssetsByStoryId(storyId, extraAssetIds) {
    var sid = String(storyId || '').trim();
    var toDelete = {};
    if (Array.isArray(extraAssetIds)) {
      extraAssetIds.forEach(function(id) {
        if (id) toDelete[String(id).trim()] = true;
      });
    } else if (extraAssetIds) {
      toDelete[String(extraAssetIds).trim()] = true;
    }
    try {
      var avatarIndex = await dbGetConfig(KEYS.DREAM_AVATAR_INDEX);
      if (avatarIndex && typeof avatarIndex === 'object') {
        Object.keys(avatarIndex).forEach(function(aid) {
          var item = avatarIndex[aid];
          if (item && sid && String(item.storyId || '').trim() === sid) {
            toDelete[aid] = true;
          }
        });
      }
    } catch (_) {}
    var idsToRemove = Object.keys(toDelete).filter(Boolean);
    var removedCount = 0;
    for (var i = 0; i < idsToRemove.length; i++) {
      var deleted = await deleteDreamAvatarAssetIfUnreferenced(idsToRemove[i], { excludeStoryId: sid });
      if (deleted) removedCount++;
    }
    return removedCount;
  }

  function generateDreamAvatarPresetId() {
    return 'dream_ap_' + Date.now() + '_' + Math.random().toString(36).slice(2, 7);
  }

  function normalizeDreamAvatarPresetConfig(raw) {
    var src = raw && typeof raw === 'object' ? raw : {};
    var showAvatars = src.showAvatars === true || src.showAvatars === 'true';

    var avatarShape = cleanDreamAppearanceString(src.avatarShape, 'circle');
    if (avatarShape !== 'circle' && avatarShape !== 'rounded' && avatarShape !== 'square') {
      avatarShape = 'circle';
    }

    var avatarSize = cleanDreamAppearanceString(src.avatarSize, '36px');
    if (!/^\d+(\.\d+)?(px|rem|em|%)$/i.test(avatarSize)) {
      avatarSize = '36px';
    }

    function normalizeRoleAvatar(sourceTypeVal, assetIdVal, urlVal, nameVal, defaultName) {
      var rawSrc = cleanDreamAppearanceString(sourceTypeVal, '').toLowerCase();
      var sourceType = (rawSrc === 'upload' || rawSrc === 'url') ? rawSrc : '';
      var assetId = cleanDreamAppearanceString(assetIdVal, '');
      var rawUrl = cleanDreamAppearanceString(urlVal, '');
      // 严格只接受持久化 http/https URL，拒绝临时 blob: URL 或内联 Base64 进入预设字段
      var remoteUrl = /^https?:\/\//i.test(rawUrl) ? rawUrl : '';
      var name = cleanDreamAppearanceString(nameVal, '').slice(0, 80).trim();

      if (!sourceType) {
        if (assetId) sourceType = 'upload';
        else if (remoteUrl) sourceType = 'url';
      }

      if (sourceType === 'upload') {
        remoteUrl = '';
        if (!assetId) {
          sourceType = '';
          name = '';
        } else if (!name) {
          name = defaultName;
        }
      } else if (sourceType === 'url') {
        assetId = '';
        if (!remoteUrl) {
          sourceType = '';
          name = '';
        } else if (!name) {
          name = defaultName;
        }
      } else {
        assetId = '';
        remoteUrl = '';
        name = '';
      }

      return {
        sourceType: sourceType,
        assetId: assetId,
        url: remoteUrl,
        name: name
      };
    }

    var userAva = normalizeRoleAvatar(
      src.userAvatarSourceType,
      src.userAvatarAssetId,
      src.userAvatarUrl,
      src.userAvatarName,
      '自定义用户头像'
    );
    var aiAva = normalizeRoleAvatar(
      src.aiAvatarSourceType,
      src.aiAvatarAssetId,
      src.aiAvatarUrl,
      src.aiAvatarName,
      '自定义 AI 头像'
    );

    return {
      showAvatars: showAvatars,
      avatarShape: avatarShape,
      avatarSize: avatarSize,
      userAvatarSourceType: userAva.sourceType,
      userAvatarAssetId: userAva.assetId,
      userAvatarUrl: userAva.url,
      userAvatarName: userAva.name,
      aiAvatarSourceType: aiAva.sourceType,
      aiAvatarAssetId: aiAva.assetId,
      aiAvatarUrl: aiAva.url,
      aiAvatarName: aiAva.name
    };
  }

  function normalizeDreamAvatarPresetRecord(raw) {
    if (!raw || typeof raw !== 'object') return null;
    var id = String(raw.id || '').trim();
    var name = cleanDreamAppearanceString(raw.name, '').slice(0, 40).trim();
    if (!id || !name) return null;
    var now = Date.now();
    var createdAt = Number(raw.createdAt) || now;
    var updatedAt = Number(raw.updatedAt) || createdAt;
    var cfgSource = raw.config && typeof raw.config === 'object' ? raw.config : raw;
    return {
      id: id,
      name: name,
      schemaVersion: 1,
      createdAt: createdAt,
      updatedAt: updatedAt,
      config: normalizeDreamAvatarPresetConfig(cfgSource)
    };
  }

  function applyDreamAvatarPresetToAppearanceConfig(baseAppearanceConfig, presetOrConfig) {
    var baseNorm = normalizeLocalDreamAppearanceConfig(baseAppearanceConfig);
    var cfgSource = presetOrConfig && typeof presetOrConfig === 'object'
      ? (presetOrConfig.config && typeof presetOrConfig.config === 'object' ? presetOrConfig.config : presetOrConfig)
      : {};
    var snap = normalizeDreamAvatarPresetConfig(cfgSource);
    var merged = deepClone(baseNorm);
    // 严格仅替换头像相关字段，绝不改动背景、字体、字号、普通气泡、气泡圆角、信息栏、九图异形气泡与高级 CSS
    merged.showAvatars = snap.showAvatars;
    merged.avatarShape = snap.avatarShape;
    merged.avatarSize = snap.avatarSize;
    merged.userAvatarSourceType = snap.userAvatarSourceType;
    merged.userAvatarAssetId = snap.userAvatarAssetId;
    merged.userAvatarUrl = snap.userAvatarUrl;
    merged.userAvatarName = snap.userAvatarName;
    merged.aiAvatarSourceType = snap.aiAvatarSourceType;
    merged.aiAvatarAssetId = snap.aiAvatarAssetId;
    merged.aiAvatarUrl = snap.aiAvatarUrl;
    merged.aiAvatarName = snap.aiAvatarName;
    return normalizeLocalDreamAppearanceConfig(merged);
  }

  async function listDreamAvatarPresets() {
    var ids = await readDreamAvatarPresetKey(KEYS.DREAM_AVATAR_PRESET_IDS);
    if (!Array.isArray(ids) || ids.length === 0) return [];
    var seen = {};
    var results = [];
    for (var i = 0; i < ids.length; i++) {
      var pid = String(ids[i] || '').trim();
      if (!pid || seen[pid]) continue;
      seen[pid] = true;
      var raw = await readDreamAvatarPresetKey(KEYS.DREAM_AVATAR_PRESET_PREFIX + pid);
      var norm = normalizeDreamAvatarPresetRecord(raw);
      if (norm) results.push(norm);
    }
    results.sort(function(a, b) {
      return (Number(b.createdAt) || 0) - (Number(a.createdAt) || 0);
    });
    return deepClone(results);
  }

  async function getDreamAvatarPreset(presetId) {
    var pid = String(presetId || '').trim();
    if (!pid) return null;
    var raw = await readDreamAvatarPresetKey(KEYS.DREAM_AVATAR_PRESET_PREFIX + pid);
    var norm = normalizeDreamAvatarPresetRecord(raw);
    return norm ? deepClone(norm) : null;
  }

  async function saveDreamAvatarPreset(params) {
    var p = params && typeof params === 'object' ? params : {};
    var name = cleanDreamAppearanceString(p.name, '').slice(0, 40).trim();
    if (!name) {
      throw new Error('请输入头像预设名称');
    }
    var cfgSource = p.config && typeof p.config === 'object'
      ? p.config
      : (p.appearanceConfig && typeof p.appearanceConfig === 'object' ? p.appearanceConfig : {});
    var snapshot = normalizeDreamAvatarPresetConfig(cfgSource);
    if (snapshot.userAvatarSourceType === 'upload') {
      var existingUserAsset = await getDreamAvatarAsset(snapshot.userAvatarAssetId);
      if (!existingUserAsset || !existingUserAsset.dataUrl) {
        throw new Error('当前用户本地头像资源未持久保存或已失效，请重新上传后再保存预设');
      }
    }
    if (snapshot.aiAvatarSourceType === 'upload') {
      var existingAiAsset = await getDreamAvatarAsset(snapshot.aiAvatarAssetId);
      if (!existingAiAsset || !existingAiAsset.dataUrl) {
        throw new Error('当前 AI 本地头像资源未持久保存或已失效，请重新上传后再保存预设');
      }
    }
    var now = Date.now();
    var presetId = generateDreamAvatarPresetId();
    var record = {
      id: presetId,
      name: name,
      schemaVersion: 1,
      createdAt: now,
      updatedAt: now,
      config: snapshot
    };

    await writeDreamAvatarPresetKey(KEYS.DREAM_AVATAR_PRESET_PREFIX + presetId, record);

    var existingIds = await readDreamAvatarPresetKey(KEYS.DREAM_AVATAR_PRESET_IDS);
    var nextIds = Array.isArray(existingIds) ? existingIds.slice() : [];
    nextIds = nextIds.filter(function(item) {
      return String(item || '').trim() && String(item || '').trim() !== presetId;
    });
    nextIds.unshift(presetId);
    await writeDreamAvatarPresetKey(KEYS.DREAM_AVATAR_PRESET_IDS, nextIds);

    return deepClone(record);
  }

  var _dreamBubbleMemoryFallback = {};

  function generateDreamBubbleAssetId(storyId, role) {
    var cleanSid = String(storyId || 'story').replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 24) || 'story';
    var cleanRole = role === 'ai' ? 'ai' : 'user';
    return 'dream_bubble_' + cleanRole + '_' + cleanSid + '_' + Date.now() + '_' + Math.random().toString(36).slice(2, 7);
  }

  function collectStoryBubbleAssetIds(storyObj) {
    var app = storyObj && storyObj.appearanceConfig && typeof storyObj.appearanceConfig === 'object'
      ? storyObj.appearanceConfig
      : (storyObj && typeof storyObj === 'object' ? storyObj : null);
    if (!app) return [];
    var seen = {};
    var fields = [
      'userBubbleAssetId',
      'userBubbleOriginalAssetId',
      'aiBubbleAssetId',
      'aiBubbleOriginalAssetId'
    ];
    fields.forEach(function(k) {
      var v = app[k] ? String(app[k]).trim() : '';
      if (v) seen[v] = true;
    });
    return Object.keys(seen);
  }

  async function readDreamNineSlicePresetKey(key) {
    var dbRef = await waitForConfigDB(800);
    if (dbRef && dbRef.config) {
      try {
        var op = function() { return dbRef.config.get(key); };
        var row = typeof global.runWanWanDBRead === 'function'
          ? await global.runWanWanDBRead(op)
          : await op();
        if (row && row.value !== undefined) {
          return deepClone(row.value);
        }
        return undefined;
      } catch (err) {
        console.warn('[AiWorkspaceStorage] readDreamNineSlicePresetKey fallback:', key, err);
      }
    }
    return dbGetConfig(key);
  }

  async function writeDreamNineSlicePresetKey(key, value) {
    var payload = deepClone(value);
    var dbRef = await waitForConfigDB(1200);
    if (dbRef && dbRef.config) {
      var op = function() {
        return dbRef.config.put({ key: key, value: payload });
      };
      if (typeof global.runWanWanDBIdempotentWrite === 'function') {
        await global.runWanWanDBIdempotentWrite(op);
      } else {
        await op();
      }
      return payload;
    }
    return dbPutConfig(key, payload);
  }

  async function isDreamBubbleAssetReferencedByOtherStories(bubbleAssetId, excludeStoryId) {
    var bid = String(bubbleAssetId || '').trim();
    if (!bid) return false;
    var excludeSid = String(excludeStoryId || '').trim();
    try {
      var storyIds = await listDreamStoryIds();
      for (var i = 0; i < storyIds.length; i++) {
        var sid = String(storyIds[i] || '').trim();
        if (!sid || (excludeSid && sid === excludeSid)) continue;
        var st = null;
        try {
          st = await dbGetConfig(KEYS.DREAM_STORY_PREFIX + sid);
        } catch (_) {}
        if (!st) continue;
        var refIds = collectStoryBubbleAssetIds(st);
        if (refIds.indexOf(bid) !== -1) {
          return true;
        }
      }
    } catch (_) {}
    return false;
  }

  async function isDreamBubbleAssetReferencedByNineSlicePresets(bubbleAssetId, excludePresetId) {
    var bid = String(bubbleAssetId || '').trim();
    if (!bid) return false;
    var excludePid = String(excludePresetId || '').trim();
    try {
      var presetIds = await readDreamNineSlicePresetKey(KEYS.DREAM_NINESLICE_PRESET_IDS);
      if (Array.isArray(presetIds)) {
        for (var i = 0; i < presetIds.length; i++) {
          var pid = String(presetIds[i] || '').trim();
          if (!pid || (excludePid && pid === excludePid)) continue;
          var rawPreset = null;
          try {
            rawPreset = await readDreamNineSlicePresetKey(KEYS.DREAM_NINESLICE_PRESET_PREFIX + pid);
          } catch (_) {}
          if (!rawPreset) continue;
          var pCfg = rawPreset.config && typeof rawPreset.config === 'object' ? rawPreset.config : rawPreset;
          var refIds = collectStoryBubbleAssetIds(pCfg);
          if (refIds.indexOf(bid) !== -1) {
            return true;
          }
          if (Array.isArray(rawPreset.referencedAssetIds) && rawPreset.referencedAssetIds.indexOf(bid) !== -1) {
            return true;
          }
        }
      }
    } catch (_) {}
    return false;
  }

  async function isDreamBubbleAssetReferenced(bubbleAssetId, excludeStoryIdOrOpts) {
    var bid = String(bubbleAssetId || '').trim();
    if (!bid) return false;
    var excludeSid = '';
    var excludePid = '';
    var excludeThemePid = '';
    if (excludeStoryIdOrOpts && typeof excludeStoryIdOrOpts === 'object') {
      excludeSid = String(excludeStoryIdOrOpts.excludeStoryId || '').trim();
      excludePid = String(excludeStoryIdOrOpts.excludePresetId || '').trim();
      excludeThemePid = String(excludeStoryIdOrOpts.excludeThemePresetId || '').trim();
    } else if (typeof excludeStoryIdOrOpts === 'string') {
      excludeSid = excludeStoryIdOrOpts.trim();
    }
    if (await isDreamBubbleAssetReferencedByOtherStories(bid, excludeSid)) {
      return true;
    }
    if (await isDreamBubbleAssetReferencedByNineSlicePresets(bid, excludePid)) {
      return true;
    }
    if (await isAssetReferencedByDreamThemePresets('bubble', bid, excludeThemePid)) {
      return true;
    }
    return false;
  }

  async function saveDreamBubbleAsset(params) {
    var p = params && typeof params === 'object' ? params : {};
    var storyId = String(p.storyId || '').trim();
    var role = String(p.role || 'user').toLowerCase() === 'ai' ? 'ai' : 'user';
    var bubbleId = String(p.id || '').trim() || generateDreamBubbleAssetId(storyId, role);
    var fileName = cleanDreamAppearanceString(p.fileName || p.originalName, role === 'ai' ? 'AI气泡九图图片' : '用户气泡九图图片');
    var mimeType = cleanDreamAppearanceString(p.mimeType, 'image/png');
    var dataUrl = String(p.dataUrl || '').trim();
    var width = Number(p.width) || 0;
    var height = Number(p.height) || 0;
    var isCropped = p.isCropped === true;
    var originalAssetId = cleanDreamAppearanceString(p.originalAssetId, '');
    var now = Date.now();

    var assetRecord = {
      id: bubbleId,
      storyId: storyId,
      role: role,
      fileName: fileName,
      mimeType: mimeType,
      size: Number(p.size) || dataUrl.length,
      width: width,
      height: height,
      isCropped: isCropped,
      originalAssetId: originalAssetId,
      dataUrl: dataUrl,
      createdAt: now,
      updatedAt: now
    };

    _dreamBubbleMemoryFallback[bubbleId] = assetRecord;

    var dbRef = await waitForConfigDB(1200);
    if (dbRef && dbRef.config) {
      var key = KEYS.DREAM_BUBBLE_ASSET_PREFIX + bubbleId;
      var op = function() {
        return dbRef.config.put({ key: key, value: assetRecord });
      };
      if (typeof global.runWanWanDBIdempotentWrite === 'function') {
        await global.runWanWanDBIdempotentWrite(op);
      } else {
        await op();
      }
    }

    var bubbleIndex = (await dbGetConfig(KEYS.DREAM_BUBBLE_INDEX)) || {};
    if (typeof bubbleIndex !== 'object' || Array.isArray(bubbleIndex)) {
      bubbleIndex = {};
    }
    bubbleIndex[bubbleId] = {
      id: bubbleId,
      storyId: storyId,
      role: role,
      fileName: fileName,
      mimeType: mimeType,
      size: assetRecord.size,
      width: width,
      height: height,
      isCropped: isCropped,
      originalAssetId: originalAssetId,
      createdAt: now
    };
    await dbPutConfig(KEYS.DREAM_BUBBLE_INDEX, bubbleIndex);

    return deepClone(assetRecord);
  }

  async function getDreamBubbleAsset(bubbleAssetId) {
    var bid = String(bubbleAssetId || '').trim();
    if (!bid) return null;
    if (_dreamBubbleMemoryFallback[bid] && _dreamBubbleMemoryFallback[bid].dataUrl) {
      return deepClone(_dreamBubbleMemoryFallback[bid]);
    }
    var dbRef = await waitForConfigDB(1000);
    if (dbRef && dbRef.config) {
      try {
        var key = KEYS.DREAM_BUBBLE_ASSET_PREFIX + bid;
        var op = function() { return dbRef.config.get(key); };
        var row = typeof global.runWanWanDBRead === 'function'
          ? await global.runWanWanDBRead(op)
          : await op();
        if (row && row.value && row.value.dataUrl) {
          _dreamBubbleMemoryFallback[bid] = row.value;
          return deepClone(row.value);
        }
      } catch (err) {
        console.warn('[AiWorkspaceStorage] getDreamBubbleAsset error:', bid, err);
      }
    }
    return null;
  }

  async function deleteDreamBubbleAsset(bubbleAssetId) {
    var bid = String(bubbleAssetId || '').trim();
    if (!bid) return false;
    delete _dreamBubbleMemoryFallback[bid];
    var dbRef = await waitForConfigDB(1000);
    if (dbRef && dbRef.config) {
      try {
        var key = KEYS.DREAM_BUBBLE_ASSET_PREFIX + bid;
        var op = function() { return dbRef.config.delete(key); };
        if (typeof global.runWanWanDBIdempotentWrite === 'function') {
          await global.runWanWanDBIdempotentWrite(op);
        } else {
          await op();
        }
      } catch (_) {}
    }
    try {
      var bubbleIndex = await dbGetConfig(KEYS.DREAM_BUBBLE_INDEX);
      if (bubbleIndex && typeof bubbleIndex === 'object' && bubbleIndex[bid]) {
        delete bubbleIndex[bid];
        await dbPutConfig(KEYS.DREAM_BUBBLE_INDEX, bubbleIndex);
      }
    } catch (_) {}
    return true;
  }

  async function deleteDreamBubbleAssetIfUnreferenced(bubbleAssetId, excludeStoryIdOrOpts) {
    var bid = String(bubbleAssetId || '').trim();
    if (!bid) return false;
    var stillUsed = await isDreamBubbleAssetReferenced(bid, excludeStoryIdOrOpts);
    if (stillUsed) return false;
    return deleteDreamBubbleAsset(bid);
  }

  async function deleteDreamBubbleAssetsByStoryId(storyId, extraAssetIds) {
    var sid = String(storyId || '').trim();
    var toDelete = {};
    if (Array.isArray(extraAssetIds)) {
      extraAssetIds.forEach(function(id) {
        if (id) toDelete[String(id).trim()] = true;
      });
    } else if (extraAssetIds) {
      toDelete[String(extraAssetIds).trim()] = true;
    }
    try {
      var bubbleIndex = await dbGetConfig(KEYS.DREAM_BUBBLE_INDEX);
      if (bubbleIndex && typeof bubbleIndex === 'object') {
        Object.keys(bubbleIndex).forEach(function(bid) {
          var item = bubbleIndex[bid];
          if (item && sid && String(item.storyId || '').trim() === sid) {
            toDelete[bid] = true;
          }
        });
      }
    } catch (_) {}
    var idsToRemove = Object.keys(toDelete).filter(Boolean);
    var removedCount = 0;
    for (var i = 0; i < idsToRemove.length; i++) {
      var deleted = await deleteDreamBubbleAssetIfUnreferenced(idsToRemove[i], { excludeStoryId: sid });
      if (deleted) removedCount++;
    }
    return removedCount;
  }

  // ===== 织梦九图异形气泡独立预设库（跨故事共享，保存用户与 AI 双方完整配置及 IndexedDB 素材引用） =====
  function generateDreamNineSlicePresetId() {
    return 'dream_ns_preset_' + Date.now() + '_' + Math.random().toString(36).slice(2, 7);
  }

  function sanitizeDreamNineSliceAssetId(rawVal) {
    var s = cleanDreamAppearanceString(rawVal, '');
    if (!s) return '';
    // 严格拒绝临时 blob: URL、内联 data: URL 或远程 URL 冒充持久素材 ID
    if (/^(blob:|data:|https?:)/i.test(s)) {
      return '';
    }
    return s;
  }

  function normalizeDreamNineSlicePresetConfig(raw) {
    var src = raw && typeof raw === 'object' ? raw : {};
    var cleanedInput = Object.assign({}, src, {
      userBubbleAssetId: sanitizeDreamNineSliceAssetId(src.userBubbleAssetId),
      userBubbleOriginalAssetId: sanitizeDreamNineSliceAssetId(src.userBubbleOriginalAssetId),
      aiBubbleAssetId: sanitizeDreamNineSliceAssetId(src.aiBubbleAssetId),
      aiBubbleOriginalAssetId: sanitizeDreamNineSliceAssetId(src.aiBubbleOriginalAssetId)
    });
    var norm = normalizeLocalDreamAppearanceConfig(cleanedInput);
    return {
      nineSliceEnabled: !!norm.nineSliceEnabled,
      userBubbleAssetId: norm.userBubbleAssetId || '',
      userBubbleAssetName: norm.userBubbleAssetName || '',
      userBubbleAssetSize: Number(norm.userBubbleAssetSize) || 0,
      userBubbleAssetWidth: Number(norm.userBubbleAssetWidth) || 0,
      userBubbleAssetHeight: Number(norm.userBubbleAssetHeight) || 0,
      userBubbleOriginalAssetId: norm.userBubbleOriginalAssetId || '',
      userBubbleOriginalWidth: Number(norm.userBubbleOriginalWidth) || 0,
      userBubbleOriginalHeight: Number(norm.userBubbleOriginalHeight) || 0,
      userBubbleCropRect: norm.userBubbleCropRect ? deepClone(norm.userBubbleCropRect) : null,
      userBubbleSlice: norm.userBubbleSlice ? deepClone(norm.userBubbleSlice) : null,
      userBubblePadding: norm.userBubblePadding ? deepClone(norm.userBubblePadding) : null,
      aiBubbleAssetId: norm.aiBubbleAssetId || '',
      aiBubbleAssetName: norm.aiBubbleAssetName || '',
      aiBubbleAssetSize: Number(norm.aiBubbleAssetSize) || 0,
      aiBubbleAssetWidth: Number(norm.aiBubbleAssetWidth) || 0,
      aiBubbleAssetHeight: Number(norm.aiBubbleAssetHeight) || 0,
      aiBubbleOriginalAssetId: norm.aiBubbleOriginalAssetId || '',
      aiBubbleOriginalWidth: Number(norm.aiBubbleOriginalWidth) || 0,
      aiBubbleOriginalHeight: Number(norm.aiBubbleOriginalHeight) || 0,
      aiBubbleCropRect: norm.aiBubbleCropRect ? deepClone(norm.aiBubbleCropRect) : null,
      aiBubbleSlice: norm.aiBubbleSlice ? deepClone(norm.aiBubbleSlice) : null,
      aiBubblePadding: norm.aiBubblePadding ? deepClone(norm.aiBubblePadding) : null
    };
  }

  function normalizeDreamNineSlicePresetRecord(raw) {
    if (!raw || typeof raw !== 'object') return null;
    var id = String(raw.id || '').trim();
    var name = cleanDreamAppearanceString(raw.name, '').slice(0, 40).trim();
    if (!id || !name) return null;
    var now = Date.now();
    var createdAt = Number(raw.createdAt) || now;
    var updatedAt = Number(raw.updatedAt) || createdAt;
    var cfgSource = raw.config && typeof raw.config === 'object' ? raw.config : raw;
    var normCfg = normalizeDreamNineSlicePresetConfig(cfgSource);
    return {
      id: id,
      name: name,
      schemaVersion: 1,
      createdAt: createdAt,
      updatedAt: updatedAt,
      referencedAssetIds: collectStoryBubbleAssetIds(normCfg),
      config: normCfg
    };
  }

  function applyDreamNineSlicePresetToAppearanceConfig(baseAppearanceConfig, presetOrConfig) {
    var baseNorm = normalizeLocalDreamAppearanceConfig(baseAppearanceConfig);
    var cfgSource = presetOrConfig && typeof presetOrConfig === 'object'
      ? (presetOrConfig.config && typeof presetOrConfig.config === 'object' ? presetOrConfig.config : presetOrConfig)
      : {};
    var snap = normalizeDreamNineSlicePresetConfig(cfgSource);
    var merged = deepClone(baseNorm);
    // 严格仅替换九图异形气泡相关字段，绝不改动普通消息气泡、字体、背景、头像与自定义 CSS
    merged.nineSliceEnabled = !!snap.nineSliceEnabled;
    merged.userBubbleAssetId = snap.userBubbleAssetId;
    merged.userBubbleAssetName = snap.userBubbleAssetName;
    merged.userBubbleAssetSize = snap.userBubbleAssetSize;
    merged.userBubbleAssetWidth = snap.userBubbleAssetWidth;
    merged.userBubbleAssetHeight = snap.userBubbleAssetHeight;
    merged.userBubbleOriginalAssetId = snap.userBubbleOriginalAssetId;
    merged.userBubbleOriginalWidth = snap.userBubbleOriginalWidth;
    merged.userBubbleOriginalHeight = snap.userBubbleOriginalHeight;
    merged.userBubbleCropRect = snap.userBubbleCropRect ? deepClone(snap.userBubbleCropRect) : null;
    merged.userBubbleSlice = snap.userBubbleSlice ? deepClone(snap.userBubbleSlice) : null;
    merged.userBubblePadding = snap.userBubblePadding ? deepClone(snap.userBubblePadding) : null;
    merged.aiBubbleAssetId = snap.aiBubbleAssetId;
    merged.aiBubbleAssetName = snap.aiBubbleAssetName;
    merged.aiBubbleAssetSize = snap.aiBubbleAssetSize;
    merged.aiBubbleAssetWidth = snap.aiBubbleAssetWidth;
    merged.aiBubbleAssetHeight = snap.aiBubbleAssetHeight;
    merged.aiBubbleOriginalAssetId = snap.aiBubbleOriginalAssetId;
    merged.aiBubbleOriginalWidth = snap.aiBubbleOriginalWidth;
    merged.aiBubbleOriginalHeight = snap.aiBubbleOriginalHeight;
    merged.aiBubbleCropRect = snap.aiBubbleCropRect ? deepClone(snap.aiBubbleCropRect) : null;
    merged.aiBubbleSlice = snap.aiBubbleSlice ? deepClone(snap.aiBubbleSlice) : null;
    merged.aiBubblePadding = snap.aiBubblePadding ? deepClone(snap.aiBubblePadding) : null;
    return normalizeLocalDreamAppearanceConfig(merged);
  }

  async function listDreamNineSlicePresets() {
    var ids = await readDreamNineSlicePresetKey(KEYS.DREAM_NINESLICE_PRESET_IDS);
    if (!Array.isArray(ids) || ids.length === 0) return [];
    var seen = {};
    var results = [];
    for (var i = 0; i < ids.length; i++) {
      var pid = String(ids[i] || '').trim();
      if (!pid || seen[pid]) continue;
      seen[pid] = true;
      var raw = await readDreamNineSlicePresetKey(KEYS.DREAM_NINESLICE_PRESET_PREFIX + pid);
      var norm = normalizeDreamNineSlicePresetRecord(raw);
      if (norm) results.push(norm);
    }
    results.sort(function(a, b) {
      return (Number(b.createdAt) || 0) - (Number(a.createdAt) || 0);
    });
    return deepClone(results);
  }

  async function getDreamNineSlicePreset(presetId) {
    var pid = String(presetId || '').trim();
    if (!pid) return null;
    var raw = await readDreamNineSlicePresetKey(KEYS.DREAM_NINESLICE_PRESET_PREFIX + pid);
    var norm = normalizeDreamNineSlicePresetRecord(raw);
    return norm ? deepClone(norm) : null;
  }

  async function saveDreamNineSlicePreset(params) {
    var p = params && typeof params === 'object' ? params : {};
    var name = cleanDreamAppearanceString(p.name, '').slice(0, 40).trim();
    if (!name) {
      throw new Error('请输入九图气泡预设名称');
    }
    var cfgSource = p.config && typeof p.config === 'object'
      ? p.config
      : (p.appearanceConfig && typeof p.appearanceConfig === 'object' ? p.appearanceConfig : {});
    var snapshot = normalizeDreamNineSlicePresetConfig(cfgSource);
    var refIds = collectStoryBubbleAssetIds(snapshot);
    // 校验所有引用的原图与裁剪结果均已持久化存在于 IndexedDB（禁止仅保存失效 ID 或 Blob URL）
    for (var i = 0; i < refIds.length; i++) {
      var bid = refIds[i];
      var existingAsset = await getDreamBubbleAsset(bid);
      if (!existingAsset || !existingAsset.dataUrl || String(existingAsset.dataUrl).indexOf('data:image/') !== 0) {
        throw new Error('九图气泡关联的本地图片素材未持久保存或已失效，请重新上传后再保存预设');
      }
    }
    var now = Date.now();
    var presetId = generateDreamNineSlicePresetId();
    var record = {
      id: presetId,
      name: name,
      schemaVersion: 1,
      createdAt: now,
      updatedAt: now,
      referencedAssetIds: refIds,
      config: snapshot
    };

    await writeDreamNineSlicePresetKey(KEYS.DREAM_NINESLICE_PRESET_PREFIX + presetId, record);

    var existingIds = await readDreamNineSlicePresetKey(KEYS.DREAM_NINESLICE_PRESET_IDS);
    var nextIds = Array.isArray(existingIds) ? existingIds.slice() : [];
    nextIds = nextIds.filter(function(item) {
      return String(item || '').trim() && String(item || '').trim() !== presetId;
    });
    nextIds.unshift(presetId);
    await writeDreamNineSlicePresetKey(KEYS.DREAM_NINESLICE_PRESET_IDS, nextIds);

    return deepClone(record);
  }

  // ===== 织梦普通消息气泡预设库（独立持久化于 IndexedDB，仅包含普通气泡样式参数快照） =====
  function generateDreamBubblePresetId() {
    return 'dream_bubble_preset_' + Date.now() + '_' + Math.random().toString(36).slice(2, 7);
  }

  function sanitizeDreamBubblePresetScalar(rawVal, maxLen) {
    if (rawVal === undefined || rawVal === null) return '';
    var s = String(rawVal).trim();
    if (!s) return '';
    // 严格拒绝图片 DataURL、Blob URL 或远程 URL 进入普通气泡预设
    if (/^(data:|blob:|https?:)/i.test(s) || /url\s*\(/i.test(s)) {
      return '';
    }
    var limit = maxLen || 80;
    return s.length > limit ? s.slice(0, limit).trim() : s;
  }

  function normalizeDreamBubblePresetConfig(raw) {
    var src = raw && typeof raw === 'object' ? raw : {};
    var rawUserBg = src.userBubbleColor !== undefined ? src.userBubbleColor : src.bubbleBgUser;
    if (!rawUserBg && src.bubbleBgUser) rawUserBg = src.bubbleBgUser;
    var rawUserText = src.userTextColor !== undefined ? src.userTextColor : src.bubbleColorUser;
    if (!rawUserText && src.bubbleColorUser) rawUserText = src.bubbleColorUser;
    var rawAiBg = src.aiBubbleColor !== undefined
      ? src.aiBubbleColor
      : (src.bubbleBgAssistant !== undefined ? src.bubbleBgAssistant : src.bubbleBgAsst);
    if (!rawAiBg && (src.bubbleBgAssistant || src.bubbleBgAsst)) {
      rawAiBg = src.bubbleBgAssistant || src.bubbleBgAsst;
    }
    var rawAiText = src.aiTextColor !== undefined
      ? src.aiTextColor
      : (src.bubbleColorAssistant !== undefined ? src.bubbleColorAssistant : src.bubbleColorAsst);
    if (!rawAiText && (src.bubbleColorAssistant || src.bubbleColorAsst)) {
      rawAiText = src.bubbleColorAssistant || src.bubbleColorAsst;
    }

    var bubbleRadius = sanitizeDreamBubblePresetScalar(src.bubbleRadius, 32) || '14px';
    if (!/^\d+(\.\d+)?(px|rem|em|%)$/i.test(bubbleRadius)) {
      bubbleRadius = '14px';
    }

    var bubbleShape = sanitizeDreamBubblePresetScalar(src.bubbleShape, 24) || 'tail';
    if (bubbleShape !== 'standard' && bubbleShape !== 'tail' && bubbleShape !== 'pill' && bubbleShape !== 'sharp') {
      bubbleShape = 'tail';
    }

    var bubblePadding = sanitizeDreamBubblePresetScalar(src.bubblePadding, 40) || '12px 15px';
    if (!/^\d+(\.\d+)?(px|rem|em)(\s+\d+(\.\d+)?(px|rem|em))?$/i.test(bubblePadding)) {
      bubblePadding = '12px 15px';
    }

    var bubbleMaxWidth = sanitizeDreamBubblePresetScalar(src.bubbleMaxWidth, 32) || '86%';
    if (!/^\d+(\.\d+)?(%|px|rem|em)$/i.test(bubbleMaxWidth)) {
      bubbleMaxWidth = '86%';
    }

    return {
      userBubbleColor: sanitizeDreamBubblePresetScalar(rawUserBg, 80),
      userTextColor: sanitizeDreamBubblePresetScalar(rawUserText, 80),
      aiBubbleColor: sanitizeDreamBubblePresetScalar(rawAiBg, 80),
      aiTextColor: sanitizeDreamBubblePresetScalar(rawAiText, 80),
      bubbleRadius: bubbleRadius,
      bubbleShape: bubbleShape,
      bubblePadding: bubblePadding,
      bubbleMaxWidth: bubbleMaxWidth
    };
  }

  function normalizeDreamBubblePresetRecord(raw) {
    if (!raw || typeof raw !== 'object') return null;
    var id = String(raw.id || '').trim();
    var name = cleanDreamAppearanceString(raw.name, '').slice(0, 40).trim();
    if (!id || !name) return null;
    var now = Date.now();
    var createdAt = Number(raw.createdAt) || now;
    var updatedAt = Number(raw.updatedAt) || createdAt;
    var cfgSource = raw.config && typeof raw.config === 'object' ? raw.config : raw;
    return {
      id: id,
      name: name,
      schemaVersion: 1,
      createdAt: createdAt,
      updatedAt: updatedAt,
      config: normalizeDreamBubblePresetConfig(cfgSource)
    };
  }

  function applyDreamBubblePresetToAppearanceConfig(baseAppearanceConfig, presetOrConfig) {
    var baseNorm = normalizeLocalDreamAppearanceConfig(baseAppearanceConfig);
    var cfgSource = presetOrConfig && typeof presetOrConfig === 'object'
      ? (presetOrConfig.config && typeof presetOrConfig.config === 'object' ? presetOrConfig.config : presetOrConfig)
      : {};
    var snap = normalizeDreamBubblePresetConfig(cfgSource);
    var merged = deepClone(baseNorm);
    merged.userBubbleColor = snap.userBubbleColor;
    merged.bubbleBgUser = snap.userBubbleColor;
    merged.userTextColor = snap.userTextColor;
    merged.bubbleColorUser = snap.userTextColor;
    merged.aiBubbleColor = snap.aiBubbleColor;
    merged.bubbleBgAssistant = snap.aiBubbleColor;
    merged.aiTextColor = snap.aiTextColor;
    merged.bubbleColorAssistant = snap.aiTextColor;
    merged.bubbleRadius = snap.bubbleRadius;
    merged.bubbleShape = snap.bubbleShape;
    merged.bubblePadding = snap.bubblePadding;
    merged.bubbleMaxWidth = snap.bubbleMaxWidth;
    return normalizeLocalDreamAppearanceConfig(merged);
  }

  async function readDreamBubblePresetKey(key) {
    var dbRef = await waitForConfigDB(800);
    if (dbRef && dbRef.config) {
      try {
        var op = function() { return dbRef.config.get(key); };
        var row = typeof global.runWanWanDBRead === 'function'
          ? await global.runWanWanDBRead(op)
          : await op();
        if (row && row.value !== undefined) {
          return deepClone(row.value);
        }
        return undefined;
      } catch (err) {
        console.warn('[AiWorkspaceStorage] readDreamBubblePresetKey fallback:', key, err);
      }
    }
    return dbGetConfig(key);
  }

  async function writeDreamBubblePresetKey(key, value) {
    var payload = deepClone(value);
    var dbRef = await waitForConfigDB(1200);
    if (dbRef && dbRef.config) {
      var op = function() {
        return dbRef.config.put({ key: key, value: payload });
      };
      if (typeof global.runWanWanDBIdempotentWrite === 'function') {
        await global.runWanWanDBIdempotentWrite(op);
      } else {
        await op();
      }
      return payload;
    }
    return dbPutConfig(key, payload);
  }

  async function listDreamBubblePresets() {
    var ids = await readDreamBubblePresetKey(KEYS.DREAM_BUBBLE_PRESET_IDS);
    if (!Array.isArray(ids) || ids.length === 0) return [];
    var seen = {};
    var results = [];
    for (var i = 0; i < ids.length; i++) {
      var pid = String(ids[i] || '').trim();
      if (!pid || seen[pid]) continue;
      seen[pid] = true;
      var raw = await readDreamBubblePresetKey(KEYS.DREAM_BUBBLE_PRESET_PREFIX + pid);
      var norm = normalizeDreamBubblePresetRecord(raw);
      if (norm) results.push(norm);
    }
    results.sort(function(a, b) {
      return (Number(b.createdAt) || 0) - (Number(a.createdAt) || 0);
    });
    return deepClone(results);
  }

  async function getDreamBubblePreset(presetId) {
    var pid = String(presetId || '').trim();
    if (!pid) return null;
    var raw = await readDreamBubblePresetKey(KEYS.DREAM_BUBBLE_PRESET_PREFIX + pid);
    var norm = normalizeDreamBubblePresetRecord(raw);
    return norm ? deepClone(norm) : null;
  }

  async function saveDreamBubblePreset(params) {
    var p = params && typeof params === 'object' ? params : {};
    var name = cleanDreamAppearanceString(p.name, '').slice(0, 40).trim();
    if (!name) {
      throw new Error('请输入气泡预设名称');
    }
    var cfgSource = p.config && typeof p.config === 'object'
      ? p.config
      : (p.appearanceConfig && typeof p.appearanceConfig === 'object' ? p.appearanceConfig : {});
    var snapshot = normalizeDreamBubblePresetConfig(cfgSource);
    var now = Date.now();
    var presetId = generateDreamBubblePresetId();
    var record = {
      id: presetId,
      name: name,
      schemaVersion: 1,
      createdAt: now,
      updatedAt: now,
      config: snapshot
    };

    await writeDreamBubblePresetKey(KEYS.DREAM_BUBBLE_PRESET_PREFIX + presetId, record);

    var existingIds = await readDreamBubblePresetKey(KEYS.DREAM_BUBBLE_PRESET_IDS);
    var nextIds = Array.isArray(existingIds) ? existingIds.slice() : [];
    nextIds = nextIds.filter(function(item) {
      return String(item || '').trim() && String(item || '').trim() !== presetId;
    });
    nextIds.unshift(presetId);
    await writeDreamBubblePresetKey(KEYS.DREAM_BUBBLE_PRESET_IDS, nextIds);

    return deepClone(record);
  }

  // ===== 织梦高级美化（自定义 CSS）独立预设库（跨故事共享，严格隔离，仅覆盖 customCss） =====
  function generateDreamCssPresetId() {
    return 'dream_css_preset_' + Date.now() + '_' + Math.random().toString(36).slice(2, 7);
  }

  function normalizeDreamCssPresetName(rawName) {
    if (rawName === undefined || rawName === null) return '';
    var trimmed = String(rawName).trim();
    if (!trimmed || trimmed === 'undefined' || trimmed === 'null' || trimmed === '[object Object]') {
      return '';
    }
    return trimmed.slice(0, 40).trim();
  }

  function normalizeDreamCssPresetConfig(raw) {
    var rawCss = '';
    if (typeof raw === 'string') {
      rawCss = raw;
    } else if (raw && typeof raw === 'object') {
      if (raw.customCss !== undefined && raw.customCss !== null) {
        rawCss = raw.customCss;
      } else if (raw.css !== undefined && raw.css !== null) {
        rawCss = raw.css;
      }
    }
    var cleanCss = sanitizeDreamCustomCssText(rawCss);
    return {
      customCss: cleanCss
    };
  }

  function normalizeDreamCssPresetRecord(raw) {
    if (!raw || typeof raw !== 'object') return null;
    var id = String(raw.id || '').trim();
    var name = normalizeDreamCssPresetName(raw.name);
    if (!id || !name) return null;
    var cfgSource = raw.config && typeof raw.config === 'object'
      ? raw.config
      : { customCss: raw.customCss !== undefined ? raw.customCss : raw.css };
    var config = normalizeDreamCssPresetConfig(cfgSource);
    if (!config.customCss) return null;
    var now = Date.now();
    return {
      id: id,
      name: name,
      schemaVersion: 1,
      createdAt: Number(raw.createdAt) || now,
      updatedAt: Number(raw.updatedAt) || Number(raw.createdAt) || now,
      config: config
    };
  }

  function applyDreamCssPresetToAppearanceConfig(baseAppearanceConfig, presetOrConfig) {
    var baseNorm = normalizeLocalDreamAppearanceConfig(baseAppearanceConfig);
    var cfgSource = presetOrConfig && typeof presetOrConfig === 'object'
      ? (presetOrConfig.config && typeof presetOrConfig.config === 'object' ? presetOrConfig.config : presetOrConfig)
      : presetOrConfig;
    var snap = normalizeDreamCssPresetConfig(cfgSource);
    var merged = deepClone(baseNorm);
    merged.customCss = snap.customCss;
    return normalizeLocalDreamAppearanceConfig(merged);
  }

  async function readDreamCssPresetKey(key) {
    var dbRef = await waitForConfigDB(800);
    if (dbRef && dbRef.config) {
      try {
        var op = function() { return dbRef.config.get(key); };
        var row = typeof global.runWanWanDBRead === 'function'
          ? await global.runWanWanDBRead(op)
          : await op();
        if (row && row.value !== undefined) {
          return deepClone(row.value);
        }
        return undefined;
      } catch (err) {
        console.warn('[AiWorkspaceStorage] readDreamCssPresetKey fallback:', key, err);
      }
    }
    return dbGetConfig(key);
  }

  async function writeDreamCssPresetKey(key, value) {
    var payload = deepClone(value);
    var dbRef = await waitForConfigDB(1200);
    if (dbRef && dbRef.config) {
      var op = function() {
        return dbRef.config.put({ key: key, value: payload });
      };
      if (typeof global.runWanWanDBIdempotentWrite === 'function') {
        await global.runWanWanDBIdempotentWrite(op);
      } else {
        await op();
      }
      return payload;
    }
    return dbPutConfig(key, payload);
  }

  async function listDreamCssPresets() {
    var ids = await readDreamCssPresetKey(KEYS.DREAM_CSS_PRESET_IDS);
    if (!Array.isArray(ids) || ids.length === 0) return [];
    var seen = {};
    var results = [];
    for (var i = 0; i < ids.length; i++) {
      var pid = String(ids[i] || '').trim();
      if (!pid || seen[pid]) continue;
      seen[pid] = true;
      var raw = await readDreamCssPresetKey(KEYS.DREAM_CSS_PRESET_PREFIX + pid);
      var norm = normalizeDreamCssPresetRecord(raw);
      if (norm) results.push(norm);
    }
    results.sort(function(a, b) {
      return (Number(b.createdAt) || 0) - (Number(a.createdAt) || 0);
    });
    return deepClone(results);
  }

  async function getDreamCssPreset(presetId) {
    var pid = String(presetId || '').trim();
    if (!pid) return null;
    var raw = await readDreamCssPresetKey(KEYS.DREAM_CSS_PRESET_PREFIX + pid);
    var norm = normalizeDreamCssPresetRecord(raw);
    return norm ? deepClone(norm) : null;
  }

  async function saveDreamCssPreset(params) {
    var p = params && typeof params === 'object' ? params : {};
    var name = normalizeDreamCssPresetName(p.name);
    if (!name) {
      throw new Error('请输入 CSS 预设名称');
    }

    var rawCss = '';
    if (p.customCss !== undefined && p.customCss !== null) {
      rawCss = String(p.customCss);
    } else if (p.css !== undefined && p.css !== null) {
      rawCss = String(p.css);
    } else if (p.config && typeof p.config === 'object' && p.config.customCss !== undefined && p.config.customCss !== null) {
      rawCss = String(p.config.customCss);
    } else if (p.appearanceConfig && typeof p.appearanceConfig === 'object' && p.appearanceConfig.customCss !== undefined && p.appearanceConfig.customCss !== null) {
      rawCss = String(p.appearanceConfig.customCss);
    }

    if (!rawCss.trim()) {
      throw new Error('自定义 CSS 内容不能为空，请先填写有效 CSS');
    }

    var snapshot = normalizeDreamCssPresetConfig({ customCss: rawCss });
    if (!snapshot.customCss) {
      throw new Error('自定义 CSS 内容无效或已被安全过滤为空，无法保存预设');
    }

    var existingList = await listDreamCssPresets();
    var nameLower = name.toLowerCase();
    for (var i = 0; i < existingList.length; i++) {
      var existing = existingList[i];
      if (existing && String(existing.name || '').trim().toLowerCase() === nameLower) {
        throw new Error('已存在同名 CSS 预设「' + name + '」，请更换名称');
      }
    }

    var now = Date.now();
    var presetId = generateDreamCssPresetId();
    var record = {
      id: presetId,
      name: name,
      schemaVersion: 1,
      createdAt: now,
      updatedAt: now,
      config: {
        customCss: String(snapshot.customCss)
      }
    };

    await writeDreamCssPresetKey(KEYS.DREAM_CSS_PRESET_PREFIX + presetId, record);

    var existingIds = await readDreamCssPresetKey(KEYS.DREAM_CSS_PRESET_IDS);
    var nextIds = Array.isArray(existingIds) ? existingIds.slice() : [];
    nextIds = nextIds.filter(function(item) {
      return String(item || '').trim() && String(item || '').trim() !== presetId;
    });
    nextIds.unshift(presetId);
    await writeDreamCssPresetKey(KEYS.DREAM_CSS_PRESET_IDS, nextIds);

    return deepClone(record);
  }

  async function saveDreamFontAsset(params) {
    var p = params && typeof params === 'object' ? params : {};
    var storyId = String(p.storyId || '').trim();
    var fontId = String(p.id || '').trim() || generateDreamFontAssetId(storyId);
    var fontName = cleanDreamAppearanceString(p.fontName || p.originalName, '自定义字体');
    var format = cleanDreamAppearanceString(p.format, 'truetype').toLowerCase();
    if (['truetype', 'opentype', 'woff', 'woff2'].indexOf(format) === -1) {
      format = 'truetype';
    }
    var mimeType = cleanDreamAppearanceString(p.mimeType, 'font/ttf');
    var dataUrl = String(p.dataUrl || '').trim();
    var familyName = cleanDreamAppearanceString(p.familyName, 'AiwDreamFont_' + fontId);
    var now = Date.now();

    var assetRecord = {
      id: fontId,
      storyId: storyId,
      fontName: fontName,
      familyName: familyName,
      format: format,
      mimeType: mimeType,
      size: Number(p.size) || dataUrl.length,
      dataUrl: dataUrl,
      createdAt: now,
      updatedAt: now
    };

    _dreamFontMemoryFallback[fontId] = assetRecord;

    // 直接写入 IndexedDB (db.config)，不写入 localStorage 的全局 CACHE_STORAGE_KEY，防止大字体文件超出 localStorage 5MB 限制或拖慢每轮对话读写
    var dbRef = await waitForConfigDB(1200);
    if (dbRef && dbRef.config) {
      var key = KEYS.DREAM_FONT_ASSET_PREFIX + fontId;
      var op = function() {
        return dbRef.config.put({ key: key, value: assetRecord });
      };
      if (typeof global.runWanWanDBIdempotentWrite === 'function') {
        await global.runWanWanDBIdempotentWrite(op);
      } else {
        await op();
      }
    } else if (global.localStorage) {
      try {
        global.localStorage.setItem(KEYS.DREAM_FONT_ASSET_PREFIX + fontId, JSON.stringify(assetRecord));
      } catch (_) {}
    }

    var fontIndex = (await dbGetConfig(KEYS.DREAM_FONT_INDEX)) || {};
    if (typeof fontIndex !== 'object' || Array.isArray(fontIndex)) {
      fontIndex = {};
    }
    fontIndex[fontId] = {
      id: fontId,
      storyId: storyId,
      fontName: fontName,
      familyName: familyName,
      format: format,
      mimeType: mimeType,
      size: assetRecord.size,
      createdAt: now
    };
    await dbPutConfig(KEYS.DREAM_FONT_INDEX, fontIndex);

    return assetRecord;
  }

  async function getDreamFontAsset(fontAssetId) {
    var fid = String(fontAssetId || '').trim();
    if (!fid) return null;
    if (_dreamFontMemoryFallback[fid] && _dreamFontMemoryFallback[fid].dataUrl) {
      return _dreamFontMemoryFallback[fid];
    }
    var dbRef = await waitForConfigDB(1000);
    if (dbRef && dbRef.config) {
      try {
        var key = KEYS.DREAM_FONT_ASSET_PREFIX + fid;
        var op = function() { return dbRef.config.get(key); };
        var row = typeof global.runWanWanDBRead === 'function'
          ? await global.runWanWanDBRead(op)
          : await op();
        if (row && row.value && row.value.dataUrl) {
          _dreamFontMemoryFallback[fid] = row.value;
          return row.value;
        }
      } catch (err) {
        console.warn('[AiWorkspaceStorage] getDreamFontAsset error:', fid, err);
      }
    }
    if (global.localStorage) {
      try {
        var raw = global.localStorage.getItem(KEYS.DREAM_FONT_ASSET_PREFIX + fid);
        if (raw) {
          var parsed = JSON.parse(raw);
          if (parsed && parsed.dataUrl) {
            _dreamFontMemoryFallback[fid] = parsed;
            return parsed;
          }
        }
      } catch (_) {}
    }
    return null;
  }

  async function deleteDreamFontAsset(fontAssetId) {
    var fid = String(fontAssetId || '').trim();
    if (!fid) return false;
    delete _dreamFontMemoryFallback[fid];
    var dbRef = await waitForConfigDB(1000);
    if (dbRef && dbRef.config) {
      try {
        var key = KEYS.DREAM_FONT_ASSET_PREFIX + fid;
        var op = function() { return dbRef.config.delete(key); };
        if (typeof global.runWanWanDBIdempotentWrite === 'function') {
          await global.runWanWanDBIdempotentWrite(op);
        } else {
          await op();
        }
      } catch (_) {}
    }
    if (global.localStorage) {
      try {
        global.localStorage.removeItem(KEYS.DREAM_FONT_ASSET_PREFIX + fid);
      } catch (_) {}
    }
    try {
      var fontIndex = await dbGetConfig(KEYS.DREAM_FONT_INDEX);
      if (fontIndex && typeof fontIndex === 'object' && fontIndex[fid]) {
        delete fontIndex[fid];
        await dbPutConfig(KEYS.DREAM_FONT_INDEX, fontIndex);
      }
    } catch (_) {}
    return true;
  }

  async function isDreamFontAssetReferenced(fontAssetId, options) {
    var fid = String(fontAssetId || '').trim();
    if (!fid) return false;
    var opts = options && typeof options === 'object' ? options : {};
    var excludeSid = String(opts.excludeStoryId || '').trim();
    var excludePid = String(opts.excludePresetId || '').trim();

    try {
      var storyIds = await listDreamStoryIds();
      for (var i = 0; i < storyIds.length; i++) {
        var sid = String(storyIds[i] || '').trim();
        if (!sid || (excludeSid && sid === excludeSid)) continue;
        var st = null;
        try {
          st = await dbGetConfig(KEYS.DREAM_STORY_PREFIX + sid);
        } catch (_) {}
        var stFid = st && st.appearanceConfig && st.appearanceConfig.fontAssetId
          ? String(st.appearanceConfig.fontAssetId).trim()
          : '';
        if (stFid === fid) {
          return true;
        }
      }
    } catch (_) {}

    try {
      var presetIds = await readDreamFontPresetKey(KEYS.DREAM_FONT_PRESET_IDS);
      if (Array.isArray(presetIds)) {
        for (var j = 0; j < presetIds.length; j++) {
          var pid = String(presetIds[j] || '').trim();
          if (!pid || (excludePid && pid === excludePid)) continue;
          var rawPreset = null;
          try {
            rawPreset = await readDreamFontPresetKey(KEYS.DREAM_FONT_PRESET_PREFIX + pid);
          } catch (_) {}
          var pCfg = rawPreset && rawPreset.config && typeof rawPreset.config === 'object'
            ? rawPreset.config
            : rawPreset;
          var pFid = pCfg && pCfg.fontAssetId ? String(pCfg.fontAssetId).trim() : '';
          if (pFid === fid) {
            return true;
          }
        }
      }
    } catch (_) {}

    if (await isAssetReferencedByDreamThemePresets('font', fid, opts.excludeThemePresetId)) {
      return true;
    }

    return false;
  }

  async function deleteDreamFontAssetIfUnreferenced(fontAssetId, options) {
    var fid = String(fontAssetId || '').trim();
    if (!fid) return false;
    var stillUsed = await isDreamFontAssetReferenced(fid, options);
    if (stillUsed) return false;
    return deleteDreamFontAsset(fid);
  }

  async function deleteDreamFontAssetsByStoryId(storyId, extraFontAssetId) {
    var sid = String(storyId || '').trim();
    var toDelete = {};
    if (extraFontAssetId) {
      toDelete[String(extraFontAssetId).trim()] = true;
    }
    try {
      var fontIndex = await dbGetConfig(KEYS.DREAM_FONT_INDEX);
      if (fontIndex && typeof fontIndex === 'object') {
        Object.keys(fontIndex).forEach(function(fid) {
          var item = fontIndex[fid];
          if (item && sid && String(item.storyId || '').trim() === sid) {
            toDelete[fid] = true;
          }
        });
      }
    } catch (_) {}
    var idsToRemove = Object.keys(toDelete).filter(Boolean);
    var removedCount = 0;
    for (var i = 0; i < idsToRemove.length; i++) {
      var deleted = await deleteDreamFontAssetIfUnreferenced(idsToRemove[i], { excludeStoryId: sid });
      if (deleted) removedCount++;
    }
    return removedCount;
  }

  // ===== 织梦字体预设库（跨故事共享，IndexedDB 持久化，仅含正文字体配置快照） =====
  function generateDreamFontPresetId() {
    return 'dream_font_preset_' + Date.now() + '_' + Math.random().toString(36).slice(2, 7);
  }

  function normalizeDreamFontPresetConfig(raw) {
    var src = raw && typeof raw === 'object' ? raw : {};
    var rawSourceType = cleanDreamAppearanceString(src.fontSourceType, '').toLowerCase();
    var fontSourceType = (rawSourceType === 'upload' || rawSourceType === 'url') ? rawSourceType : '';
    var fontName = cleanDreamAppearanceString(src.fontName, '').slice(0, 80).trim();
    var fontAssetId = cleanDreamAppearanceString(src.fontAssetId, '');
    var rawUrl = cleanDreamAppearanceString(src.fontUrl, '');
    // 严格禁止保存临时 Blob URL 或 DataURL 作为远程字体 URL
    var fontUrl = /^https?:\/\//i.test(rawUrl) ? rawUrl : '';
    var fontFormat = cleanDreamAppearanceString(src.fontFormat, '').toLowerCase();
    if (['truetype', 'opentype', 'woff', 'woff2'].indexOf(fontFormat) === -1) {
      fontFormat = '';
    }
    var fontFamily = cleanDreamAppearanceString(src.fontFamily, '').slice(0, 160).trim();

    if (!fontSourceType) {
      if (fontAssetId) {
        fontSourceType = 'upload';
      } else if (fontUrl) {
        fontSourceType = 'url';
      }
    }

    if (fontSourceType === 'upload') {
      fontUrl = '';
      if (!fontAssetId) {
        fontSourceType = '';
        fontName = '';
        fontFormat = '';
        fontFamily = '';
      } else if (!fontName) {
        fontName = '本地字体';
      }
    } else if (fontSourceType === 'url') {
      fontAssetId = '';
      if (!fontUrl) {
        fontSourceType = '';
        fontName = '';
        fontFormat = '';
        fontFamily = '';
      } else if (!fontName) {
        fontName = '远程字体';
      }
    } else {
      fontAssetId = '';
      fontUrl = '';
      fontFormat = '';
      fontFamily = '';
      fontName = fontName || '默认系统字体';
    }

    return {
      fontSourceType: fontSourceType,
      fontName: fontName,
      fontAssetId: fontAssetId,
      fontUrl: fontUrl,
      fontFormat: fontFormat,
      fontFamily: fontFamily
    };
  }

  function normalizeDreamFontPresetRecord(raw) {
    if (!raw || typeof raw !== 'object') return null;
    var id = String(raw.id || '').trim();
    var name = cleanDreamAppearanceString(raw.name, '').slice(0, 40).trim();
    if (!id || !name) return null;
    var now = Date.now();
    var createdAt = Number(raw.createdAt) || now;
    var updatedAt = Number(raw.updatedAt) || createdAt;
    var cfgSource = raw.config && typeof raw.config === 'object' ? raw.config : raw;
    return {
      id: id,
      name: name,
      schemaVersion: 1,
      createdAt: createdAt,
      updatedAt: updatedAt,
      config: normalizeDreamFontPresetConfig(cfgSource)
    };
  }

  function applyDreamFontPresetToAppearanceConfig(baseAppearanceConfig, presetOrConfig) {
    var baseNorm = normalizeLocalDreamAppearanceConfig(baseAppearanceConfig);
    var cfgSource = presetOrConfig && typeof presetOrConfig === 'object'
      ? (presetOrConfig.config && typeof presetOrConfig.config === 'object' ? presetOrConfig.config : presetOrConfig)
      : {};
    var snap = normalizeDreamFontPresetConfig(cfgSource);
    var merged = deepClone(baseNorm);
    // 严格仅替换正文字体相关字段，绝不改动字号、背景、头像、消息气泡、九图异形气泡与自定义 CSS
    merged.fontSourceType = snap.fontSourceType;
    merged.fontName = snap.fontSourceType ? snap.fontName : '';
    merged.fontAssetId = snap.fontAssetId;
    merged.fontUrl = snap.fontUrl;
    merged.fontFormat = snap.fontFormat;
    merged.fontFamily = snap.fontFamily;
    return normalizeLocalDreamAppearanceConfig(merged);
  }

  async function readDreamFontPresetKey(key) {
    var dbRef = await waitForConfigDB(800);
    if (dbRef && dbRef.config) {
      try {
        var op = function() { return dbRef.config.get(key); };
        var row = typeof global.runWanWanDBRead === 'function'
          ? await global.runWanWanDBRead(op)
          : await op();
        if (row && row.value !== undefined) {
          return deepClone(row.value);
        }
        return undefined;
      } catch (err) {
        console.warn('[AiWorkspaceStorage] readDreamFontPresetKey fallback:', key, err);
      }
    }
    return dbGetConfig(key);
  }

  async function writeDreamFontPresetKey(key, value) {
    var payload = deepClone(value);
    var dbRef = await waitForConfigDB(1200);
    if (dbRef && dbRef.config) {
      var op = function() {
        return dbRef.config.put({ key: key, value: payload });
      };
      if (typeof global.runWanWanDBIdempotentWrite === 'function') {
        await global.runWanWanDBIdempotentWrite(op);
      } else {
        await op();
      }
      return payload;
    }
    return dbPutConfig(key, payload);
  }

  async function listDreamFontPresets() {
    var ids = await readDreamFontPresetKey(KEYS.DREAM_FONT_PRESET_IDS);
    if (!Array.isArray(ids) || ids.length === 0) return [];
    var seen = {};
    var results = [];
    for (var i = 0; i < ids.length; i++) {
      var pid = String(ids[i] || '').trim();
      if (!pid || seen[pid]) continue;
      seen[pid] = true;
      var raw = await readDreamFontPresetKey(KEYS.DREAM_FONT_PRESET_PREFIX + pid);
      var norm = normalizeDreamFontPresetRecord(raw);
      if (norm) results.push(norm);
    }
    results.sort(function(a, b) {
      return (Number(b.createdAt) || 0) - (Number(a.createdAt) || 0);
    });
    return deepClone(results);
  }

  async function getDreamFontPreset(presetId) {
    var pid = String(presetId || '').trim();
    if (!pid) return null;
    var raw = await readDreamFontPresetKey(KEYS.DREAM_FONT_PRESET_PREFIX + pid);
    var norm = normalizeDreamFontPresetRecord(raw);
    return norm ? deepClone(norm) : null;
  }

  async function saveDreamFontPreset(params) {
    var p = params && typeof params === 'object' ? params : {};
    var name = cleanDreamAppearanceString(p.name, '').slice(0, 40).trim();
    if (!name) {
      throw new Error('请输入字体预设名称');
    }
    var cfgSource = p.config && typeof p.config === 'object'
      ? p.config
      : (p.appearanceConfig && typeof p.appearanceConfig === 'object' ? p.appearanceConfig : {});
    var snapshot = normalizeDreamFontPresetConfig(cfgSource);
    if (snapshot.fontSourceType === 'upload') {
      var existingAsset = await getDreamFontAsset(snapshot.fontAssetId);
      if (!existingAsset || !existingAsset.dataUrl) {
        throw new Error('当前本地字体资源未持久保存或已失效，请重新上传字体后再保存预设');
      }
    }
    var now = Date.now();
    var presetId = generateDreamFontPresetId();
    var record = {
      id: presetId,
      name: name,
      schemaVersion: 1,
      createdAt: now,
      updatedAt: now,
      config: snapshot
    };

    await writeDreamFontPresetKey(KEYS.DREAM_FONT_PRESET_PREFIX + presetId, record);

    var existingIds = await readDreamFontPresetKey(KEYS.DREAM_FONT_PRESET_IDS);
    var nextIds = Array.isArray(existingIds) ? existingIds.slice() : [];
    nextIds = nextIds.filter(function(item) {
      return String(item || '').trim() && String(item || '').trim() !== presetId;
    });
    nextIds.unshift(presetId);
    await writeDreamFontPresetKey(KEYS.DREAM_FONT_PRESET_IDS, nextIds);

    return deepClone(record);
  }

  // ===== 织梦聊天背景图片持久化资源与独立背景预设库（IndexedDB 存储，跨故事/预设引用保护） =====
  function generateDreamBgAssetId(storyId) {
    var cleanSid = String(storyId || 'story').replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 24) || 'story';
    return 'dream_bg_' + cleanSid + '_' + Date.now() + '_' + Math.random().toString(36).slice(2, 7);
  }

  function generateDreamBgPresetId() {
    return 'dream_bg_preset_' + Date.now() + '_' + Math.random().toString(36).slice(2, 7);
  }

  async function saveDreamBgAsset(params) {
    var p = params && typeof params === 'object' ? params : {};
    var storyId = String(p.storyId || '').trim();
    var bgId = String(p.id || '').trim() || generateDreamBgAssetId(storyId);
    var fileName = cleanDreamAppearanceString(p.fileName || p.originalName, '聊天背景图片').slice(0, 80).trim();
    var mimeType = cleanDreamAppearanceString(p.mimeType, 'image/png');
    var dataUrl = String(p.dataUrl || '').trim();
    if (!dataUrl || dataUrl.indexOf('data:image/') !== 0) {
      throw new Error('背景图片数据无效，无法保存到本地资源库');
    }
    var now = Date.now();
    var assetRecord = {
      id: bgId,
      storyId: storyId,
      fileName: fileName,
      mimeType: mimeType,
      size: Number(p.size) || dataUrl.length,
      dataUrl: dataUrl,
      createdAt: now,
      updatedAt: now
    };

    _dreamBgMemoryFallback[bgId] = assetRecord;

    // 直接写入 IndexedDB (db.config)，绝不将背景图片 Base64 写入 localStorage
    var dbRef = await waitForConfigDB(1200);
    if (dbRef && dbRef.config) {
      var key = KEYS.DREAM_BG_ASSET_PREFIX + bgId;
      var op = function() {
        return dbRef.config.put({ key: key, value: assetRecord });
      };
      if (typeof global.runWanWanDBIdempotentWrite === 'function') {
        await global.runWanWanDBIdempotentWrite(op);
      } else {
        await op();
      }
    }

    var bgIndex = (await dbGetConfig(KEYS.DREAM_BG_INDEX)) || {};
    if (typeof bgIndex !== 'object' || Array.isArray(bgIndex)) {
      bgIndex = {};
    }
    bgIndex[bgId] = {
      id: bgId,
      storyId: storyId,
      fileName: fileName,
      mimeType: mimeType,
      size: assetRecord.size,
      createdAt: now
    };
    await dbPutConfig(KEYS.DREAM_BG_INDEX, bgIndex);

    return deepClone(assetRecord);
  }

  async function getDreamBgAsset(bgAssetId) {
    var bid = String(bgAssetId || '').trim();
    if (!bid) return null;
    if (_dreamBgMemoryFallback[bid] && _dreamBgMemoryFallback[bid].dataUrl) {
      return deepClone(_dreamBgMemoryFallback[bid]);
    }
    var dbRef = await waitForConfigDB(1000);
    if (dbRef && dbRef.config) {
      try {
        var key = KEYS.DREAM_BG_ASSET_PREFIX + bid;
        var op = function() { return dbRef.config.get(key); };
        var row = typeof global.runWanWanDBRead === 'function'
          ? await global.runWanWanDBRead(op)
          : await op();
        if (row && row.value && row.value.dataUrl) {
          _dreamBgMemoryFallback[bid] = row.value;
          return deepClone(row.value);
        }
      } catch (err) {
        console.warn('[AiWorkspaceStorage] getDreamBgAsset error:', bid, err);
      }
    }
    return null;
  }

  async function deleteDreamBgAsset(bgAssetId) {
    var bid = String(bgAssetId || '').trim();
    if (!bid) return false;
    delete _dreamBgMemoryFallback[bid];
    var dbRef = await waitForConfigDB(1000);
    if (dbRef && dbRef.config) {
      try {
        var key = KEYS.DREAM_BG_ASSET_PREFIX + bid;
        var op = function() { return dbRef.config.delete(key); };
        if (typeof global.runWanWanDBIdempotentWrite === 'function') {
          await global.runWanWanDBIdempotentWrite(op);
        } else {
          await op();
        }
      } catch (_) {}
    }
    try {
      var bgIndex = await dbGetConfig(KEYS.DREAM_BG_INDEX);
      if (bgIndex && typeof bgIndex === 'object' && bgIndex[bid]) {
        delete bgIndex[bid];
        await dbPutConfig(KEYS.DREAM_BG_INDEX, bgIndex);
      }
    } catch (_) {}
    return true;
  }

  async function isDreamBgAssetReferenced(bgAssetId, options) {
    var bid = String(bgAssetId || '').trim();
    if (!bid) return false;
    var opts = options && typeof options === 'object' ? options : {};
    var excludeSid = String(opts.excludeStoryId || '').trim();
    var excludePid = String(opts.excludePresetId || '').trim();

    try {
      var storyIds = await listDreamStoryIds();
      for (var i = 0; i < storyIds.length; i++) {
        var sid = String(storyIds[i] || '').trim();
        if (!sid || (excludeSid && sid === excludeSid)) continue;
        var st = null;
        try {
          st = await dbGetConfig(KEYS.DREAM_STORY_PREFIX + sid);
        } catch (_) {}
        var stBid = st && st.appearanceConfig && st.appearanceConfig.backgroundImageAssetId
          ? String(st.appearanceConfig.backgroundImageAssetId).trim()
          : '';
        if (stBid === bid) {
          return true;
        }
      }
    } catch (_) {}

    try {
      var presetIds = await readDreamBgPresetKey(KEYS.DREAM_BG_PRESET_IDS);
      if (Array.isArray(presetIds)) {
        for (var j = 0; j < presetIds.length; j++) {
          var pid = String(presetIds[j] || '').trim();
          if (!pid || (excludePid && pid === excludePid)) continue;
          var rawPreset = null;
          try {
            rawPreset = await readDreamBgPresetKey(KEYS.DREAM_BG_PRESET_PREFIX + pid);
          } catch (_) {}
          var pCfg = rawPreset && rawPreset.config && typeof rawPreset.config === 'object'
            ? rawPreset.config
            : rawPreset;
          var pBid = pCfg && pCfg.backgroundImageAssetId ? String(pCfg.backgroundImageAssetId).trim() : '';
          if (pBid === bid) {
            return true;
          }
        }
      }
    } catch (_) {}

    if (await isAssetReferencedByDreamThemePresets('bg', bid, opts.excludeThemePresetId)) {
      return true;
    }

    return false;
  }

  async function deleteDreamBgAssetIfUnreferenced(bgAssetId, options) {
    var bid = String(bgAssetId || '').trim();
    if (!bid) return false;
    var stillUsed = await isDreamBgAssetReferenced(bid, options);
    if (stillUsed) return false;
    return deleteDreamBgAsset(bid);
  }

  async function deleteDreamBgAssetsByStoryId(storyId, extraBgAssetId) {
    var sid = String(storyId || '').trim();
    var toDelete = {};
    if (extraBgAssetId) {
      toDelete[String(extraBgAssetId).trim()] = true;
    }
    try {
      var bgIndex = await dbGetConfig(KEYS.DREAM_BG_INDEX);
      if (bgIndex && typeof bgIndex === 'object') {
        Object.keys(bgIndex).forEach(function(bid) {
          var item = bgIndex[bid];
          if (item && sid && String(item.storyId || '').trim() === sid) {
            toDelete[bid] = true;
          }
        });
      }
    } catch (_) {}
    var idsToRemove = Object.keys(toDelete).filter(Boolean);
    var removedCount = 0;
    for (var i = 0; i < idsToRemove.length; i++) {
      var deleted = await deleteDreamBgAssetIfUnreferenced(idsToRemove[i], { excludeStoryId: sid });
      if (deleted) removedCount++;
    }
    return removedCount;
  }

  function sanitizeDreamBgPresetColor(rawVal) {
    var s = cleanDreamAppearanceString(rawVal, '');
    if (!s) return '';
    if (/^(data:|blob:|https?:)/i.test(s) || /url\s*\(/i.test(s)) {
      return '';
    }
    return s.length > 80 ? s.slice(0, 80).trim() : s;
  }

  function normalizeDreamBgPresetConfig(raw) {
    var src = raw && typeof raw === 'object' ? raw : {};
    var backgroundColor = sanitizeDreamBgPresetColor(src.backgroundColor);

    var rawOpacity = src.bgOpacity !== undefined && src.bgOpacity !== null && src.bgOpacity !== ''
      ? Number(src.bgOpacity)
      : 1;
    var bgOpacity = Number.isFinite(rawOpacity) ? Math.max(0, Math.min(1, rawOpacity)) : 1;

    var bgDisplayMode = cleanDreamAppearanceString(src.bgDisplayMode, 'cover');
    if (bgDisplayMode !== 'cover' && bgDisplayMode !== 'contain' && bgDisplayMode !== 'repeat' && bgDisplayMode !== 'center') {
      bgDisplayMode = 'cover';
    }

    var rawSourceType = cleanDreamAppearanceString(src.backgroundImageSourceType, '').toLowerCase();
    var sourceType = (rawSourceType === 'upload' || rawSourceType === 'url') ? rawSourceType : '';
    var assetId = cleanDreamAppearanceString(src.backgroundImageAssetId, '');
    var imageName = cleanDreamAppearanceString(src.backgroundImageName, '').slice(0, 80).trim();
    var rawUrl = cleanDreamAppearanceString(
      src.backgroundImageUrl !== undefined ? src.backgroundImageUrl : src.backgroundImage,
      ''
    );
    // 严格只接受持久化远程 http/https URL，拒绝临时 blob: URL、页面临时路径或内联 Base64 进入预设字段
    var remoteUrl = /^https?:\/\//i.test(rawUrl) ? rawUrl : '';

    if (!sourceType) {
      if (assetId) {
        sourceType = 'upload';
      } else if (remoteUrl) {
        sourceType = 'url';
      }
    }

    if (sourceType === 'upload') {
      remoteUrl = '';
      if (!assetId) {
        sourceType = '';
        imageName = '';
      } else if (!imageName) {
        imageName = '本地背景图片';
      }
    } else if (sourceType === 'url') {
      assetId = '';
      imageName = '';
      if (!remoteUrl) {
        sourceType = '';
      }
    } else {
      assetId = '';
      imageName = '';
      remoteUrl = '';
    }

    return {
      backgroundColor: backgroundColor,
      backgroundImageSourceType: sourceType,
      backgroundImageAssetId: assetId,
      backgroundImageName: imageName,
      backgroundImageUrl: remoteUrl,
      bgOpacity: bgOpacity,
      bgDisplayMode: bgDisplayMode
    };
  }

  function normalizeDreamBgPresetRecord(raw) {
    if (!raw || typeof raw !== 'object') return null;
    var id = String(raw.id || '').trim();
    var name = cleanDreamAppearanceString(raw.name, '').slice(0, 40).trim();
    if (!id || !name) return null;
    var now = Date.now();
    var createdAt = Number(raw.createdAt) || now;
    var updatedAt = Number(raw.updatedAt) || createdAt;
    var cfgSource = raw.config && typeof raw.config === 'object' ? raw.config : raw;
    return {
      id: id,
      name: name,
      schemaVersion: 1,
      createdAt: createdAt,
      updatedAt: updatedAt,
      config: normalizeDreamBgPresetConfig(cfgSource)
    };
  }

  function applyDreamBgPresetToAppearanceConfig(baseAppearanceConfig, presetOrConfig) {
    var baseNorm = normalizeLocalDreamAppearanceConfig(baseAppearanceConfig);
    var cfgSource = presetOrConfig && typeof presetOrConfig === 'object'
      ? (presetOrConfig.config && typeof presetOrConfig.config === 'object' ? presetOrConfig.config : presetOrConfig)
      : {};
    var snap = normalizeDreamBgPresetConfig(cfgSource);
    var merged = deepClone(baseNorm);
    // 严格仅替换背景相关字段，绝不改动字体、头像、普通气泡、九图异形气泡与高级 CSS
    merged.backgroundColor = snap.backgroundColor;
    merged.backgroundImage = snap.backgroundImageSourceType === 'url' ? snap.backgroundImageUrl : '';
    merged.backgroundImageAssetId = snap.backgroundImageSourceType === 'upload' ? snap.backgroundImageAssetId : '';
    merged.backgroundImageName = snap.backgroundImageSourceType === 'upload' ? snap.backgroundImageName : '';
    merged.bgOpacity = snap.bgOpacity;
    merged.bgDisplayMode = snap.bgDisplayMode;
    return normalizeLocalDreamAppearanceConfig(merged);
  }

  async function readDreamBgPresetKey(key) {
    var dbRef = await waitForConfigDB(800);
    if (dbRef && dbRef.config) {
      try {
        var op = function() { return dbRef.config.get(key); };
        var row = typeof global.runWanWanDBRead === 'function'
          ? await global.runWanWanDBRead(op)
          : await op();
        if (row && row.value !== undefined) {
          return deepClone(row.value);
        }
        return undefined;
      } catch (err) {
        console.warn('[AiWorkspaceStorage] readDreamBgPresetKey fallback:', key, err);
      }
    }
    return dbGetConfig(key);
  }

  async function writeDreamBgPresetKey(key, value) {
    var payload = deepClone(value);
    var dbRef = await waitForConfigDB(1200);
    if (dbRef && dbRef.config) {
      var op = function() {
        return dbRef.config.put({ key: key, value: payload });
      };
      if (typeof global.runWanWanDBIdempotentWrite === 'function') {
        await global.runWanWanDBIdempotentWrite(op);
      } else {
        await op();
      }
      return payload;
    }
    return dbPutConfig(key, payload);
  }

  async function listDreamBgPresets() {
    var ids = await readDreamBgPresetKey(KEYS.DREAM_BG_PRESET_IDS);
    if (!Array.isArray(ids) || ids.length === 0) return [];
    var seen = {};
    var results = [];
    for (var i = 0; i < ids.length; i++) {
      var pid = String(ids[i] || '').trim();
      if (!pid || seen[pid]) continue;
      seen[pid] = true;
      var raw = await readDreamBgPresetKey(KEYS.DREAM_BG_PRESET_PREFIX + pid);
      var norm = normalizeDreamBgPresetRecord(raw);
      if (norm) results.push(norm);
    }
    results.sort(function(a, b) {
      return (Number(b.createdAt) || 0) - (Number(a.createdAt) || 0);
    });
    return deepClone(results);
  }

  async function getDreamBgPreset(presetId) {
    var pid = String(presetId || '').trim();
    if (!pid) return null;
    var raw = await readDreamBgPresetKey(KEYS.DREAM_BG_PRESET_PREFIX + pid);
    var norm = normalizeDreamBgPresetRecord(raw);
    return norm ? deepClone(norm) : null;
  }

  async function saveDreamBgPreset(params) {
    var p = params && typeof params === 'object' ? params : {};
    var name = cleanDreamAppearanceString(p.name, '').slice(0, 40).trim();
    if (!name) {
      throw new Error('请输入背景预设名称');
    }
    var cfgSource = p.config && typeof p.config === 'object'
      ? p.config
      : (p.appearanceConfig && typeof p.appearanceConfig === 'object' ? p.appearanceConfig : {});
    var snapshot = normalizeDreamBgPresetConfig(cfgSource);
    if (snapshot.backgroundImageSourceType === 'upload') {
      var existingAsset = await getDreamBgAsset(snapshot.backgroundImageAssetId);
      if (!existingAsset || !existingAsset.dataUrl) {
        throw new Error('当前本地背景图片资源未持久保存或已失效，请重新上传后再保存预设');
      }
    }
    var now = Date.now();
    var presetId = generateDreamBgPresetId();
    var record = {
      id: presetId,
      name: name,
      schemaVersion: 1,
      createdAt: now,
      updatedAt: now,
      config: snapshot
    };

    await writeDreamBgPresetKey(KEYS.DREAM_BG_PRESET_PREFIX + presetId, record);

    var existingIds = await readDreamBgPresetKey(KEYS.DREAM_BG_PRESET_IDS);
    var nextIds = Array.isArray(existingIds) ? existingIds.slice() : [];
    nextIds = nextIds.filter(function(item) {
      return String(item || '').trim() && String(item || '').trim() !== presetId;
    });
    nextIds.unshift(presetId);
    await writeDreamBgPresetKey(KEYS.DREAM_BG_PRESET_IDS, nextIds);

    return deepClone(record);
  }

  // ===== 织梦整体主题方案预设库（跨故事共享，IndexedDB 持久化完整六分区配置快照与资源引用保护） =====
  function generateDreamThemePresetId() {
    return 'dream_theme_preset_' + Date.now() + '_' + Math.random().toString(36).slice(2, 7);
  }

  function normalizeDreamThemePresetName(rawName) {
    if (rawName === undefined || rawName === null) return '';
    var trimmed = String(rawName).trim();
    if (!trimmed || trimmed === 'undefined' || trimmed === 'null' || trimmed === '[object Object]') {
      return '';
    }
    return trimmed.slice(0, 40).trim();
  }

  function sanitizeDreamThemeAssetId(rawVal) {
    var s = cleanDreamAppearanceString(rawVal, '');
    if (!s) return '';
    // 严格拒绝临时 blob: URL、内联 data: URL 或远程 URL 冒充持久 IndexedDB 素材 ID
    if (/^(blob:|data:|https?:)/i.test(s)) {
      return '';
    }
    return s;
  }

  async function readDreamThemePresetKey(key) {
    var dbRef = await waitForConfigDB(800);
    if (dbRef && dbRef.config) {
      try {
        var op = function() { return dbRef.config.get(key); };
        var row = typeof global.runWanWanDBRead === 'function'
          ? await global.runWanWanDBRead(op)
          : await op();
        if (row && row.value !== undefined) {
          return deepClone(row.value);
        }
        return undefined;
      } catch (err) {
        console.warn('[AiWorkspaceStorage] readDreamThemePresetKey fallback:', key, err);
      }
    }
    return dbGetConfig(key);
  }

  async function writeDreamThemePresetKey(key, value) {
    var payload = deepClone(value);
    var dbRef = await waitForConfigDB(1200);
    if (dbRef && dbRef.config) {
      var op = function() {
        return dbRef.config.put({ key: key, value: payload });
      };
      if (typeof global.runWanWanDBIdempotentWrite === 'function') {
        await global.runWanWanDBIdempotentWrite(op);
      } else {
        await op();
      }
      return payload;
    }
    return dbPutConfig(key, payload);
  }

  function normalizeDreamThemePresetSections(raw) {
    var src = raw && typeof raw === 'object' ? raw : {};
    var rawSections = src.sections && typeof src.sections === 'object' ? src.sections : null;

    var fontSrc = rawSections && rawSections.font && typeof rawSections.font === 'object' ? rawSections.font : src;
    var bgSrc = rawSections && rawSections.background && typeof rawSections.background === 'object' ? rawSections.background : src;
    var avatarSrc = rawSections && rawSections.avatar && typeof rawSections.avatar === 'object' ? rawSections.avatar : src;
    var bubbleSrc = rawSections && rawSections.bubble && typeof rawSections.bubble === 'object' ? rawSections.bubble : src;
    var nineSliceSrc = rawSections && rawSections.nineSlice && typeof rawSections.nineSlice === 'object' ? rawSections.nineSlice : src;
    var cssSrc = rawSections && rawSections.customCss && typeof rawSections.customCss === 'object' ? rawSections.customCss : src;

    // 1. 字体分区（包含本地字体资源引用或远程字体 URL，以及字号、字重、行高、间距等排版配置）
    var cleanedFontInput = Object.assign({}, fontSrc, {
      fontAssetId: sanitizeDreamThemeAssetId(fontSrc.fontAssetId)
    });
    var normFontCore = normalizeDreamFontPresetConfig(cleanedFontInput);
    var normTypography = normalizeLocalDreamAppearanceConfig({
      fontSize: fontSrc.fontSize,
      fontWeight: fontSrc.fontWeight,
      lineHeight: fontSrc.lineHeight,
      textColor: fontSrc.textColor,
      messageSpacing: fontSrc.messageSpacing
    });
    var fontSection = {
      fontSourceType: normFontCore.fontSourceType,
      fontName: normFontCore.fontName,
      fontAssetId: normFontCore.fontAssetId,
      fontUrl: normFontCore.fontUrl,
      fontFormat: normFontCore.fontFormat,
      fontFamily: normFontCore.fontFamily,
      fontSize: normTypography.fontSize,
      fontWeight: normTypography.fontWeight,
      lineHeight: normTypography.lineHeight,
      textColor: normTypography.textColor,
      messageSpacing: normTypography.messageSpacing
    };

    // 2. 背景分区（包含背景色、本地背景资源引用或远程 URL、透明度与显示模式）
    var cleanedBgInput = Object.assign({}, bgSrc, {
      backgroundImageAssetId: sanitizeDreamThemeAssetId(bgSrc.backgroundImageAssetId)
    });
    var backgroundSection = normalizeDreamBgPresetConfig(cleanedBgInput);

    // 3. 头像分区（包含用户/AI 头像资源引用或远程 URL 及显示开关、形状、尺寸、状态栏/信息卡显示配置）
    var cleanedAvatarInput = Object.assign({}, avatarSrc, {
      userAvatarAssetId: sanitizeDreamThemeAssetId(avatarSrc.userAvatarAssetId),
      aiAvatarAssetId: sanitizeDreamThemeAssetId(avatarSrc.aiAvatarAssetId)
    });
    var normAvatarCore = normalizeDreamAvatarPresetConfig(cleanedAvatarInput);
    var avatarSection = {
      showAvatars: normAvatarCore.showAvatars,
      avatarShape: normAvatarCore.avatarShape,
      avatarSize: normAvatarCore.avatarSize,
      showStatusBar: avatarSrc.showStatusBar !== false && avatarSrc.showStatusBar !== 'false',
      showInfoCard: avatarSrc.showInfoCard !== false && avatarSrc.showInfoCard !== 'false',
      userAvatarSourceType: normAvatarCore.userAvatarSourceType,
      userAvatarAssetId: normAvatarCore.userAvatarAssetId,
      userAvatarUrl: normAvatarCore.userAvatarUrl,
      userAvatarName: normAvatarCore.userAvatarName,
      aiAvatarSourceType: normAvatarCore.aiAvatarSourceType,
      aiAvatarAssetId: normAvatarCore.aiAvatarAssetId,
      aiAvatarUrl: normAvatarCore.aiAvatarUrl,
      aiAvatarName: normAvatarCore.aiAvatarName
    };

    // 4. 普通消息气泡分区（用户/AI 背景色、文字色、圆角、形状、内边距、最大宽度）
    var bubbleSection = normalizeDreamBubblePresetConfig(bubbleSrc);

    // 5. 九图异形气泡分区（必须包含原始图片引用、裁剪图片引用、裁剪参数、九宫格切割参数和文字内边距）
    var normNineSliceCore = normalizeDreamNineSlicePresetConfig(nineSliceSrc);
    var nineSliceActiveTab = cleanDreamAppearanceString(nineSliceSrc.nineSliceActiveTab, 'user').toLowerCase() === 'ai' ? 'ai' : 'user';
    var nineSliceSection = Object.assign({}, normNineSliceCore, {
      nineSliceActiveTab: nineSliceActiveTab
    });

    // 6. 高级美化（自定义 CSS）分区（允许为空字符串，严格做安全过滤）
    var customCssSection = normalizeDreamCssPresetConfig(cssSrc);

    return {
      font: fontSection,
      background: backgroundSection,
      avatar: avatarSection,
      bubble: bubbleSection,
      nineSlice: nineSliceSection,
      customCss: customCssSection
    };
  }

  function collectDreamThemeAssetRefs(sections, assetMetaMap) {
    var sec = sections && typeof sections === 'object' ? sections : normalizeDreamThemePresetSections({});
    var metaMap = assetMetaMap && typeof assetMetaMap === 'object' ? assetMetaMap : {};
    var fontSec = sec.font || {};
    var bgSec = sec.background || {};
    var avatarSec = sec.avatar || {};
    var nineSliceSec = sec.nineSlice || {};

    var fontAssetIds = [];
    if (fontSec.fontSourceType === 'upload' && fontSec.fontAssetId) {
      fontAssetIds.push(fontSec.fontAssetId);
    }

    var bgAssetIds = [];
    if (bgSec.backgroundImageSourceType === 'upload' && bgSec.backgroundImageAssetId) {
      bgAssetIds.push(bgSec.backgroundImageAssetId);
    }

    var avatarAssetIds = [];
    if (avatarSec.userAvatarSourceType === 'upload' && avatarSec.userAvatarAssetId) {
      avatarAssetIds.push(avatarSec.userAvatarAssetId);
    }
    if (avatarSec.aiAvatarSourceType === 'upload' && avatarSec.aiAvatarAssetId && avatarAssetIds.indexOf(avatarSec.aiAvatarAssetId) === -1) {
      avatarAssetIds.push(avatarSec.aiAvatarAssetId);
    }

    var bubbleAssetIds = collectStoryBubbleAssetIds(nineSliceSec);

    function pickAssetMeta(id) {
      var m = id && metaMap[id] && typeof metaMap[id] === 'object' ? metaMap[id] : null;
      if (!m) return null;
      return {
        mimeType: cleanDreamAppearanceString(m.mimeType, ''),
        size: Number(m.size) || 0
      };
    }

    var fontMeta = pickAssetMeta(fontSec.fontAssetId);
    var bgMeta = pickAssetMeta(bgSec.backgroundImageAssetId);
    var userAvaMeta = pickAssetMeta(avatarSec.userAvatarAssetId);
    var aiAvaMeta = pickAssetMeta(avatarSec.aiAvatarAssetId);
    var userBubbleMeta = pickAssetMeta(nineSliceSec.userBubbleAssetId);
    var userBubbleOrigMeta = pickAssetMeta(nineSliceSec.userBubbleOriginalAssetId);
    var aiBubbleMeta = pickAssetMeta(nineSliceSec.aiBubbleAssetId);
    var aiBubbleOrigMeta = pickAssetMeta(nineSliceSec.aiBubbleOriginalAssetId);

    return {
      fontAssetIds: fontAssetIds,
      bgAssetIds: bgAssetIds,
      avatarAssetIds: avatarAssetIds,
      bubbleAssetIds: bubbleAssetIds,
      remoteUrls: {
        fontUrl: fontSec.fontSourceType === 'url' ? (fontSec.fontUrl || '') : '',
        backgroundImageUrl: bgSec.backgroundImageSourceType === 'url' ? (bgSec.backgroundImageUrl || '') : '',
        userAvatarUrl: avatarSec.userAvatarSourceType === 'url' ? (avatarSec.userAvatarUrl || '') : '',
        aiAvatarUrl: avatarSec.aiAvatarSourceType === 'url' ? (avatarSec.aiAvatarUrl || '') : ''
      },
      summary: {
        font: {
          sourceType: fontSec.fontSourceType || '',
          assetId: fontSec.fontAssetId || '',
          name: fontSec.fontName || '',
          format: fontSec.fontFormat || '',
          url: fontSec.fontSourceType === 'url' ? (fontSec.fontUrl || '') : '',
          mimeType: fontMeta ? fontMeta.mimeType : '',
          size: fontMeta ? fontMeta.size : 0
        },
        background: {
          sourceType: bgSec.backgroundImageSourceType || '',
          assetId: bgSec.backgroundImageAssetId || '',
          name: bgSec.backgroundImageName || '',
          url: bgSec.backgroundImageSourceType === 'url' ? (bgSec.backgroundImageUrl || '') : '',
          mimeType: bgMeta ? bgMeta.mimeType : '',
          size: bgMeta ? bgMeta.size : 0
        },
        userAvatar: {
          sourceType: avatarSec.userAvatarSourceType || '',
          assetId: avatarSec.userAvatarAssetId || '',
          name: avatarSec.userAvatarName || '',
          url: avatarSec.userAvatarSourceType === 'url' ? (avatarSec.userAvatarUrl || '') : '',
          mimeType: userAvaMeta ? userAvaMeta.mimeType : '',
          size: userAvaMeta ? userAvaMeta.size : 0
        },
        aiAvatar: {
          sourceType: avatarSec.aiAvatarSourceType || '',
          assetId: avatarSec.aiAvatarAssetId || '',
          name: avatarSec.aiAvatarName || '',
          url: avatarSec.aiAvatarSourceType === 'url' ? (avatarSec.aiAvatarUrl || '') : '',
          mimeType: aiAvaMeta ? aiAvaMeta.mimeType : '',
          size: aiAvaMeta ? aiAvaMeta.size : 0
        },
        userNineSlice: {
          assetId: nineSliceSec.userBubbleAssetId || '',
          originalAssetId: nineSliceSec.userBubbleOriginalAssetId || '',
          name: nineSliceSec.userBubbleAssetName || '',
          width: Number(nineSliceSec.userBubbleAssetWidth) || 0,
          height: Number(nineSliceSec.userBubbleAssetHeight) || 0,
          originalWidth: Number(nineSliceSec.userBubbleOriginalWidth) || 0,
          originalHeight: Number(nineSliceSec.userBubbleOriginalHeight) || 0,
          mimeType: userBubbleMeta ? userBubbleMeta.mimeType : '',
          size: (userBubbleMeta && userBubbleMeta.size) || Number(nineSliceSec.userBubbleAssetSize) || 0,
          originalSize: userBubbleOrigMeta ? userBubbleOrigMeta.size : 0
        },
        aiNineSlice: {
          assetId: nineSliceSec.aiBubbleAssetId || '',
          originalAssetId: nineSliceSec.aiBubbleOriginalAssetId || '',
          name: nineSliceSec.aiBubbleAssetName || '',
          width: Number(nineSliceSec.aiBubbleAssetWidth) || 0,
          height: Number(nineSliceSec.aiBubbleAssetHeight) || 0,
          originalWidth: Number(nineSliceSec.aiBubbleOriginalWidth) || 0,
          originalHeight: Number(nineSliceSec.aiBubbleOriginalHeight) || 0,
          mimeType: aiBubbleMeta ? aiBubbleMeta.mimeType : '',
          size: (aiBubbleMeta && aiBubbleMeta.size) || Number(nineSliceSec.aiBubbleAssetSize) || 0,
          originalSize: aiBubbleOrigMeta ? aiBubbleOrigMeta.size : 0
        }
      }
    };
  }

  function normalizeDreamThemePresetRecord(raw) {
    if (!raw || typeof raw !== 'object') return null;
    var id = String(raw.id || '').trim();
    var name = normalizeDreamThemePresetName(raw.name);
    if (!id || !name) return null;
    var now = Date.now();
    var createdAt = Number(raw.createdAt) || now;
    var updatedAt = Number(raw.updatedAt) || createdAt;
    var sectionsSource = raw.sections && typeof raw.sections === 'object'
      ? { sections: raw.sections }
      : (raw.config && typeof raw.config === 'object' ? raw.config : raw);
    var sections = normalizeDreamThemePresetSections(sectionsSource);
    var preservedMeta = {};
    var rawSummary = raw.assetRefs && raw.assetRefs.summary && typeof raw.assetRefs.summary === 'object'
      ? raw.assetRefs.summary
      : null;
    if (rawSummary) {
      if (rawSummary.font && rawSummary.font.assetId) {
        preservedMeta[rawSummary.font.assetId] = { mimeType: rawSummary.font.mimeType, size: rawSummary.font.size };
      }
      if (rawSummary.background && rawSummary.background.assetId) {
        preservedMeta[rawSummary.background.assetId] = { mimeType: rawSummary.background.mimeType, size: rawSummary.background.size };
      }
      if (rawSummary.userAvatar && rawSummary.userAvatar.assetId) {
        preservedMeta[rawSummary.userAvatar.assetId] = { mimeType: rawSummary.userAvatar.mimeType, size: rawSummary.userAvatar.size };
      }
      if (rawSummary.aiAvatar && rawSummary.aiAvatar.assetId) {
        preservedMeta[rawSummary.aiAvatar.assetId] = { mimeType: rawSummary.aiAvatar.mimeType, size: rawSummary.aiAvatar.size };
      }
      if (rawSummary.userNineSlice && rawSummary.userNineSlice.assetId) {
        preservedMeta[rawSummary.userNineSlice.assetId] = { mimeType: rawSummary.userNineSlice.mimeType, size: rawSummary.userNineSlice.size };
      }
      if (rawSummary.userNineSlice && rawSummary.userNineSlice.originalAssetId) {
        preservedMeta[rawSummary.userNineSlice.originalAssetId] = { mimeType: rawSummary.userNineSlice.mimeType, size: rawSummary.userNineSlice.originalSize };
      }
      if (rawSummary.aiNineSlice && rawSummary.aiNineSlice.assetId) {
        preservedMeta[rawSummary.aiNineSlice.assetId] = { mimeType: rawSummary.aiNineSlice.mimeType, size: rawSummary.aiNineSlice.size };
      }
      if (rawSummary.aiNineSlice && rawSummary.aiNineSlice.originalAssetId) {
        preservedMeta[rawSummary.aiNineSlice.originalAssetId] = { mimeType: rawSummary.aiNineSlice.mimeType, size: rawSummary.aiNineSlice.originalSize };
      }
    }
    var assetRefs = collectDreamThemeAssetRefs(sections, preservedMeta);
    return {
      id: id,
      name: name,
      schemaVersion: 1,
      createdAt: createdAt,
      updatedAt: updatedAt,
      sections: sections,
      assetRefs: assetRefs
    };
  }

  async function isAssetReferencedByDreamThemePresets(assetCategory, assetId, excludeThemePresetId) {
    var cleanId = String(assetId || '').trim();
    if (!cleanId) return false;
    var excludePid = String(excludeThemePresetId || '').trim();
    try {
      var presetIds = await readDreamThemePresetKey(KEYS.DREAM_THEME_PRESET_IDS);
      if (!Array.isArray(presetIds) || presetIds.length === 0) return false;
      for (var i = 0; i < presetIds.length; i++) {
        var pid = String(presetIds[i] || '').trim();
        if (!pid || (excludePid && pid === excludePid)) continue;
        var rawPreset = null;
        try {
          rawPreset = await readDreamThemePresetKey(KEYS.DREAM_THEME_PRESET_PREFIX + pid);
        } catch (_) {}
        if (!rawPreset || typeof rawPreset !== 'object') continue;
        var refs = rawPreset.assetRefs && typeof rawPreset.assetRefs === 'object' ? rawPreset.assetRefs : null;
        var secs = rawPreset.sections && typeof rawPreset.sections === 'object' ? rawPreset.sections : null;

        if (assetCategory === 'font') {
          if (refs && Array.isArray(refs.fontAssetIds) && refs.fontAssetIds.indexOf(cleanId) !== -1) return true;
          if (secs && secs.font && String(secs.font.fontAssetId || '').trim() === cleanId) return true;
        } else if (assetCategory === 'bg') {
          if (refs && Array.isArray(refs.bgAssetIds) && refs.bgAssetIds.indexOf(cleanId) !== -1) return true;
          if (secs && secs.background && String(secs.background.backgroundImageAssetId || '').trim() === cleanId) return true;
        } else if (assetCategory === 'avatar') {
          if (refs && Array.isArray(refs.avatarAssetIds) && refs.avatarAssetIds.indexOf(cleanId) !== -1) return true;
          if (secs && secs.avatar) {
            if (String(secs.avatar.userAvatarAssetId || '').trim() === cleanId) return true;
            if (String(secs.avatar.aiAvatarAssetId || '').trim() === cleanId) return true;
          }
        } else if (assetCategory === 'bubble') {
          if (refs && Array.isArray(refs.bubbleAssetIds) && refs.bubbleAssetIds.indexOf(cleanId) !== -1) return true;
          if (secs && secs.nineSlice) {
            var nsIds = collectStoryBubbleAssetIds(secs.nineSlice);
            if (nsIds.indexOf(cleanId) !== -1) return true;
          }
        }
      }
    } catch (_) {}
    return false;
  }

  async function listDreamThemePresets() {
    var ids = await readDreamThemePresetKey(KEYS.DREAM_THEME_PRESET_IDS);
    if (!Array.isArray(ids) || ids.length === 0) return [];
    var seen = {};
    var results = [];
    for (var i = 0; i < ids.length; i++) {
      var pid = String(ids[i] || '').trim();
      if (!pid || seen[pid]) continue;
      seen[pid] = true;
      var raw = await readDreamThemePresetKey(KEYS.DREAM_THEME_PRESET_PREFIX + pid);
      var norm = normalizeDreamThemePresetRecord(raw);
      if (norm) results.push(norm);
    }
    results.sort(function(a, b) {
      return (Number(b.createdAt) || 0) - (Number(a.createdAt) || 0);
    });
    return deepClone(results);
  }

  async function getDreamThemePreset(presetId) {
    var pid = String(presetId || '').trim();
    if (!pid) return null;
    var raw = await readDreamThemePresetKey(KEYS.DREAM_THEME_PRESET_PREFIX + pid);
    var norm = normalizeDreamThemePresetRecord(raw);
    return norm ? deepClone(norm) : null;
  }

  async function saveDreamThemePreset(params) {
    var p = params && typeof params === 'object' ? params : {};
    var name = normalizeDreamThemePresetName(p.name);
    if (!name) {
      throw new Error('请输入整体主题名称');
    }

    // 同名校验：不允许静默覆盖已有同名整体主题
    var existingList = await listDreamThemePresets();
    var nameLower = name.toLowerCase();
    for (var ei = 0; ei < existingList.length; ei++) {
      var existingItem = existingList[ei];
      if (existingItem && String(existingItem.name || '').trim().toLowerCase() === nameLower) {
        var dupErr = new Error('已存在同名整体主题「' + name + '」，请更换其他名称');
        dupErr.code = 'DUPLICATE_NAME';
        throw dupErr;
      }
    }

    var rawSource = p.sections && typeof p.sections === 'object'
      ? { sections: p.sections }
      : (p.appearanceConfig && typeof p.appearanceConfig === 'object'
        ? p.appearanceConfig
        : (p.config && typeof p.config === 'object' ? p.config : {}));

    var sections = normalizeDreamThemePresetSections(rawSource);
    var tempRefs = collectDreamThemeAssetRefs(sections);
    var verifiedMetaMap = {};

    // 校验本地字体资源已持久化在 IndexedDB
    for (var fi = 0; fi < tempRefs.fontAssetIds.length; fi++) {
      var fid = tempRefs.fontAssetIds[fi];
      var fontAsset = await getDreamFontAsset(fid);
      if (!fontAsset || !fontAsset.dataUrl) {
        throw new Error('当前本地字体资源未持久保存或已失效，请重新上传后再保存整体主题');
      }
      verifiedMetaMap[fid] = { mimeType: fontAsset.mimeType || '', size: Number(fontAsset.size) || 0 };
    }

    // 校验本地背景图片资源已持久化在 IndexedDB
    for (var bi = 0; bi < tempRefs.bgAssetIds.length; bi++) {
      var bgId = tempRefs.bgAssetIds[bi];
      var bgAsset = await getDreamBgAsset(bgId);
      if (!bgAsset || !bgAsset.dataUrl) {
        throw new Error('当前本地背景图片资源未持久保存或已失效，请重新上传后再保存整体主题');
      }
      verifiedMetaMap[bgId] = { mimeType: bgAsset.mimeType || '', size: Number(bgAsset.size) || 0 };
    }

    // 校验本地用户/AI 头像图片资源已持久化在 IndexedDB
    for (var ai = 0; ai < tempRefs.avatarAssetIds.length; ai++) {
      var avaId = tempRefs.avatarAssetIds[ai];
      var avaAsset = await getDreamAvatarAsset(avaId);
      if (!avaAsset || !avaAsset.dataUrl) {
        throw new Error('当前本地头像图片资源未持久保存或已失效，请重新上传后再保存整体主题');
      }
      verifiedMetaMap[avaId] = { mimeType: avaAsset.mimeType || '', size: Number(avaAsset.size) || 0 };
    }

    // 校验九图异形气泡所有引用的原图与裁剪图资源均已持久化在 IndexedDB
    for (var ni = 0; ni < tempRefs.bubbleAssetIds.length; ni++) {
      var bid = tempRefs.bubbleAssetIds[ni];
      var bubbleAsset = await getDreamBubbleAsset(bid);
      if (!bubbleAsset || !bubbleAsset.dataUrl || String(bubbleAsset.dataUrl).indexOf('data:image/') !== 0) {
        throw new Error('九图异形气泡关联的本地图片资源未持久保存或已失效，请重新上传后再保存整体主题');
      }
      verifiedMetaMap[bid] = { mimeType: bubbleAsset.mimeType || '', size: Number(bubbleAsset.size) || 0 };
    }

    var assetRefs = collectDreamThemeAssetRefs(sections, verifiedMetaMap);
    var now = Date.now();
    var presetId = generateDreamThemePresetId();
    var record = {
      id: presetId,
      name: name,
      schemaVersion: 1,
      createdAt: now,
      updatedAt: now,
      sections: deepClone(sections),
      assetRefs: deepClone(assetRefs)
    };

    await writeDreamThemePresetKey(KEYS.DREAM_THEME_PRESET_PREFIX + presetId, record);

    var existingIds = await readDreamThemePresetKey(KEYS.DREAM_THEME_PRESET_IDS);
    var nextIds = Array.isArray(existingIds) ? existingIds.slice() : [];
    nextIds = nextIds.filter(function(item) {
      return String(item || '').trim() && String(item || '').trim() !== presetId;
    });
    nextIds.unshift(presetId);
    await writeDreamThemePresetKey(KEYS.DREAM_THEME_PRESET_IDS, nextIds);

    return deepClone(record);
  }

  // ===== 织梦专属预设（叙事预设）按用户隔离存储 =====
  function sanitizeUserId(rawUserId) {
    var uid = String(rawUserId == null ? '' : rawUserId).trim();
    if (!uid) return '';
    var lower = uid.toLowerCase();
    if (uid === '*' || lower === 'all' || lower === 'any') return '';
    return uid;
  }

  function getCurrentUserId(explicitUserId) {
    var explicit = sanitizeUserId(explicitUserId);
    if (explicit) return explicit;
    try {
      if (global.AiWorkspaceAuth && typeof global.AiWorkspaceAuth.getCurrentUserId === 'function') {
        var authUid = sanitizeUserId(global.AiWorkspaceAuth.getCurrentUserId());
        if (authUid) return authUid;
      }
    } catch (_) {}
    try {
      if (global.__aiwCurrentUserId) {
        var winUid = sanitizeUserId(global.__aiwCurrentUserId);
        if (winUid) return winUid;
      }
    } catch (_) {}
    return DEFAULT_LOCAL_USER_ID;
  }

  function normalizeDreamNarrativeStyle(rawStyle) {
    var clean = String(rawStyle == null ? '' : rawStyle).trim();
    return DREAM_NARRATIVE_STYLE_VALUES.indexOf(clean) >= 0 ? clean : DEFAULT_DREAM_NARRATIVE_STYLE;
  }

  function validateDreamNarrativeStyle(rawStyle) {
    var clean = String(rawStyle == null ? '' : rawStyle).trim();
    if (DREAM_NARRATIVE_STYLE_VALUES.indexOf(clean) < 0) {
      var invalidErr = new Error('不支持的叙事风格选项');
      invalidErr.code = 'INVALID_NARRATIVE_STYLE';
      throw invalidErr;
    }
    return clean;
  }

  function getDreamPresetNarrativeStyle(presetRecord) {
    if (!presetRecord || typeof presetRecord !== 'object') {
      return DEFAULT_DREAM_NARRATIVE_STYLE;
    }
    var rawStyle = '';
    if (presetRecord.simpleConfig && typeof presetRecord.simpleConfig === 'object' && presetRecord.simpleConfig.narrativeStyle) {
      rawStyle = presetRecord.simpleConfig.narrativeStyle;
    } else if (presetRecord.narrativeStyle) {
      rawStyle = presetRecord.narrativeStyle;
    }
    return normalizeDreamNarrativeStyle(rawStyle);
  }

  function normalizeDreamStoryPacing(rawPacing) {
    var clean = String(rawPacing == null ? '' : rawPacing).trim();
    return DREAM_STORY_PACING_VALUES.indexOf(clean) >= 0 ? clean : DEFAULT_DREAM_STORY_PACING;
  }

  function validateDreamStoryPacing(rawPacing) {
    var clean = String(rawPacing == null ? '' : rawPacing).trim();
    if (DREAM_STORY_PACING_VALUES.indexOf(clean) < 0) {
      var invalidErr = new Error('不支持的剧情节奏选项');
      invalidErr.code = 'INVALID_STORY_PACING';
      throw invalidErr;
    }
    return clean;
  }

  function getDreamPresetStoryPacing(presetRecord) {
    if (!presetRecord || typeof presetRecord !== 'object') {
      return DEFAULT_DREAM_STORY_PACING;
    }
    var rawPacing = '';
    if (presetRecord.simpleConfig && typeof presetRecord.simpleConfig === 'object' && presetRecord.simpleConfig.storyPacing) {
      rawPacing = presetRecord.simpleConfig.storyPacing;
    } else if (presetRecord.storyPacing) {
      rawPacing = presetRecord.storyPacing;
    }
    return normalizeDreamStoryPacing(rawPacing);
  }

  function normalizeDreamDetailLevel(rawValue) {
    if (rawValue === null || rawValue === undefined || rawValue === '') {
      return DEFAULT_DREAM_DETAIL_LEVEL;
    }
    var num = Number(rawValue);
    if (!Number.isFinite(num)) {
      return DEFAULT_DREAM_DETAIL_LEVEL;
    }
    if (num < DREAM_DETAIL_LEVEL_MIN) num = DREAM_DETAIL_LEVEL_MIN;
    if (num > DREAM_DETAIL_LEVEL_MAX) num = DREAM_DETAIL_LEVEL_MAX;
    return Math.round(num);
  }

  function validateDreamDetailLevel(rawValue) {
    if (rawValue === null || rawValue === undefined || rawValue === '') {
      var missingErr = new Error('描写细腻程度数值无效');
      missingErr.code = 'INVALID_DETAIL_LEVEL';
      throw missingErr;
    }
    var num = Number(rawValue);
    if (!Number.isFinite(num) || num < DREAM_DETAIL_LEVEL_MIN || num > DREAM_DETAIL_LEVEL_MAX) {
      var rangeErr = new Error('描写细腻程度需在 0 到 100 之间');
      rangeErr.code = 'INVALID_DETAIL_LEVEL';
      throw rangeErr;
    }
    return Math.round(num);
  }

  function getDreamPresetDetailLevel(presetRecord) {
    if (!presetRecord || typeof presetRecord !== 'object') {
      return DEFAULT_DREAM_DETAIL_LEVEL;
    }
    if (presetRecord.simpleConfig && typeof presetRecord.simpleConfig === 'object' &&
        Object.prototype.hasOwnProperty.call(presetRecord.simpleConfig, 'detailLevel') &&
        presetRecord.simpleConfig.detailLevel !== null &&
        presetRecord.simpleConfig.detailLevel !== undefined &&
        presetRecord.simpleConfig.detailLevel !== '') {
      return normalizeDreamDetailLevel(presetRecord.simpleConfig.detailLevel);
    }
    if (Object.prototype.hasOwnProperty.call(presetRecord, 'detailLevel') &&
        presetRecord.detailLevel !== null &&
        presetRecord.detailLevel !== undefined &&
        presetRecord.detailLevel !== '') {
      return normalizeDreamDetailLevel(presetRecord.detailLevel);
    }
    return DEFAULT_DREAM_DETAIL_LEVEL;
  }

  function normalizeDreamInteractionStyle(rawStyle) {
    var clean = String(rawStyle == null ? '' : rawStyle).trim();
    return DREAM_INTERACTION_STYLE_VALUES.indexOf(clean) >= 0 ? clean : DEFAULT_DREAM_INTERACTION_STYLE;
  }

  function validateDreamInteractionStyle(rawStyle) {
    var clean = String(rawStyle == null ? '' : rawStyle).trim();
    if (DREAM_INTERACTION_STYLE_VALUES.indexOf(clean) < 0) {
      var invalidErr = new Error('不支持的角色互动方式选项');
      invalidErr.code = 'INVALID_INTERACTION_STYLE';
      throw invalidErr;
    }
    return clean;
  }

  function getDreamPresetInteractionStyle(presetRecord) {
    if (!presetRecord || typeof presetRecord !== 'object') {
      return DEFAULT_DREAM_INTERACTION_STYLE;
    }
    var rawStyle = '';
    if (presetRecord.simpleConfig && typeof presetRecord.simpleConfig === 'object' && presetRecord.simpleConfig.interactionStyle) {
      rawStyle = presetRecord.simpleConfig.interactionStyle;
    } else if (presetRecord.interactionStyle) {
      rawStyle = presetRecord.interactionStyle;
    }
    return normalizeDreamInteractionStyle(rawStyle);
  }

  var DEFAULT_DREAM_CHAR_ONLY_PLOT = true;

  function normalizeDreamCharOnlyPlot(value) {
    if (typeof value === 'boolean') return value;
    if (value === 'false' || value === 0 || value === '0') return false;
    if (value === 'true' || value === 1 || value === '1') return true;
    return DEFAULT_DREAM_CHAR_ONLY_PLOT;
  }

  function getDreamPresetCharOnlyPlot(presetRecord) {
    if (presetRecord && typeof presetRecord === 'object') {
      if (presetRecord.simpleConfig && typeof presetRecord.simpleConfig === 'object' &&
          Object.prototype.hasOwnProperty.call(presetRecord.simpleConfig, 'charOnlyPlot')) {
        return normalizeDreamCharOnlyPlot(presetRecord.simpleConfig.charOnlyPlot);
      }
      if (Object.prototype.hasOwnProperty.call(presetRecord, 'charOnlyPlot')) {
        return normalizeDreamCharOnlyPlot(presetRecord.charOnlyPlot);
      }
    }
    return DEFAULT_DREAM_CHAR_ONLY_PLOT;
  }

  function generateDreamPromptModuleId(templateKey) {
    var prefix = templateKey ? ('dream_mod_' + String(templateKey).replace(/[^a-zA-Z0-9_]/g, '') + '_') : 'dream_mod_';
    return prefix + Date.now() + '_' + Math.random().toString(36).slice(2, 7);
  }

  function isValidDreamPromptInjectionPosition(rawPos) {
    var val = String(rawPos == null ? '' : rawPos).trim();
    return !!val && DREAM_PROMPT_MODULE_INJECTION_POSITIONS.indexOf(val) >= 0;
  }

  function normalizeDreamPromptModuleInjectionPosition(rawPos) {
    var val = String(rawPos == null ? '' : rawPos).trim();
    if (DREAM_PROMPT_MODULE_INJECTION_POSITIONS.indexOf(val) >= 0) {
      return val;
    }
    return DEFAULT_DREAM_PROMPT_MODULE_INJECTION_POSITION;
  }

  function getDreamPromptModuleInjectionPosition(modRecord) {
    if (!modRecord || typeof modRecord !== 'object') {
      return DEFAULT_DREAM_PROMPT_MODULE_INJECTION_POSITION;
    }
    return normalizeDreamPromptModuleInjectionPosition(modRecord.injectionPosition);
  }

  function isValidDreamPromptPriority(rawPriority) {
    var val = String(rawPriority == null ? '' : rawPriority).trim();
    return !!val && DREAM_PROMPT_MODULE_PRIORITIES.indexOf(val) >= 0;
  }

  function normalizeDreamPromptModulePriority(rawPriority) {
    var val = String(rawPriority == null ? '' : rawPriority).trim();
    if (DREAM_PROMPT_MODULE_PRIORITIES.indexOf(val) >= 0) {
      return val;
    }
    return DEFAULT_DREAM_PROMPT_MODULE_PRIORITY;
  }

  function getDreamPromptModulePriority(modRecord) {
    if (!modRecord || typeof modRecord !== 'object') {
      return DEFAULT_DREAM_PROMPT_MODULE_PRIORITY;
    }
    return normalizeDreamPromptModulePriority(modRecord.priority);
  }

  function getDreamPromptEntryInjectionPosition(entryRecord) {
    if (!entryRecord || typeof entryRecord !== 'object') {
      return DEFAULT_DREAM_PROMPT_MODULE_INJECTION_POSITION;
    }
    return normalizeDreamPromptModuleInjectionPosition(entryRecord.injectionPosition);
  }

  function getDreamPromptEntryPriority(entryRecord) {
    if (!entryRecord || typeof entryRecord !== 'object') {
      return DEFAULT_DREAM_PROMPT_MODULE_PRIORITY;
    }
    return normalizeDreamPromptModulePriority(entryRecord.priority);
  }

  function isDreamPromptEntryEnabled(entryRecord) {
    if (!entryRecord || typeof entryRecord !== 'object') {
      return true;
    }
    return entryRecord.enabled !== false;
  }

  function isDreamPromptEntryEffective(modRecord, entryRecord) {
    if (!modRecord || typeof modRecord !== 'object') return false;
    if (modRecord.enabled !== true) return false;
    if (!entryRecord || typeof entryRecord !== 'object') return false;
    return isDreamPromptEntryEnabled(entryRecord);
  }

  function getEffectiveDreamPromptEntries(presetRecord) {
    var mods = getDreamNarrativePresetModules(presetRecord);
    var result = [];
    for (var i = 0; i < mods.length; i++) {
      var mod = mods[i];
      if (!mod || mod.enabled !== true) continue;
      var entries = getDreamPromptModuleEntries(mod);
      for (var j = 0; j < entries.length; j++) {
        if (isDreamPromptEntryEffective(mod, entries[j])) {
          result.push({
            moduleId: mod.id,
            moduleName: mod.name,
            entry: deepClone(entries[j])
          });
        }
      }
    }
    return result;
  }

  function generateDreamPromptEntryId() {
    return 'dream_entry_' + Date.now() + '_' + Math.random().toString(36).slice(2, 7);
  }

  function normalizeDreamPromptEntryRecord(rawEntry, fallbackNow, inheritedConfig) {
    if (!rawEntry || typeof rawEntry !== 'object') return null;
    var id = String(rawEntry.id || '').trim();
    if (!id) return null;
    var title = String(rawEntry.title == null ? '' : rawEntry.title).trim();
    if (!title) title = DREAM_PROMPT_LEGACY_ENTRY_TITLE;
    if (title.length > DREAM_PROMPT_ENTRY_TITLE_MAX) {
      title = title.slice(0, DREAM_PROMPT_ENTRY_TITLE_MAX);
    }
    var content = typeof rawEntry.content === 'string' ? rawEntry.content : '';
    var now = Number(fallbackNow) || Date.now();
    var createdAt = Number(rawEntry.createdAt) || now;
    var updatedAt = Number(rawEntry.updatedAt) || createdAt;
    var resolvedPos = isValidDreamPromptInjectionPosition(rawEntry.injectionPosition)
      ? String(rawEntry.injectionPosition).trim()
      : (inheritedConfig && isValidDreamPromptInjectionPosition(inheritedConfig.injectionPosition)
        ? String(inheritedConfig.injectionPosition).trim()
        : DEFAULT_DREAM_PROMPT_MODULE_INJECTION_POSITION);
    var resolvedPriority = isValidDreamPromptPriority(rawEntry.priority)
      ? String(rawEntry.priority).trim()
      : (inheritedConfig && isValidDreamPromptPriority(inheritedConfig.priority)
        ? String(inheritedConfig.priority).trim()
        : DEFAULT_DREAM_PROMPT_MODULE_PRIORITY);
    var resolvedEnabled = rawEntry.enabled === false ? false : true;
    return Object.assign({}, deepClone(rawEntry), {
      id: id,
      title: title,
      content: content,
      enabled: resolvedEnabled,
      injectionPosition: resolvedPos,
      priority: resolvedPriority,
      createdAt: createdAt,
      updatedAt: updatedAt
    });
  }

  function normalizeDreamPromptModuleEntries(rawMod, modId, modCreatedAt, modUpdatedAt, fallbackNow) {
    if (!rawMod || typeof rawMod !== 'object') return [];
    var now = Number(fallbackNow) || Date.now();
    var canInheritLegacyModConfig = rawMod.entryConfigMigrated !== true;
    var legacyInheritedConfig = canInheritLegacyModConfig
      ? {
          injectionPosition: normalizeDreamPromptModuleInjectionPosition(rawMod.injectionPosition),
          priority: normalizeDreamPromptModulePriority(rawMod.priority)
        }
      : null;
    if (Array.isArray(rawMod.entries)) {
      var list = [];
      var seen = {};
      for (var i = 0; i < rawMod.entries.length; i++) {
        var norm = normalizeDreamPromptEntryRecord(rawMod.entries[i], now, legacyInheritedConfig);
        if (norm && !seen[norm.id]) {
          seen[norm.id] = true;
          list.push(norm);
        }
      }
      return list;
    }
    if (rawMod.legacyContentMigrated === true) {
      return [];
    }
    var legacyContent = typeof rawMod.content === 'string' ? rawMod.content : '';
    if (legacyContent.trim()) {
      return [{
        id: 'dream_entry_legacy_' + String(modId || 'mod'),
        title: DREAM_PROMPT_LEGACY_ENTRY_TITLE,
        content: legacyContent,
        enabled: true,
        injectionPosition: normalizeDreamPromptModuleInjectionPosition(rawMod.injectionPosition),
        priority: normalizeDreamPromptModulePriority(rawMod.priority),
        createdAt: Number(modCreatedAt) || now,
        updatedAt: Number(modUpdatedAt) || Number(modCreatedAt) || now
      }];
    }
    return [];
  }

  function getDreamPromptModuleEntries(modRecord) {
    if (!modRecord || typeof modRecord !== 'object') return [];
    var now = Date.now();
    var modId = String(modRecord.id || 'mod').trim() || 'mod';
    var createdAt = Number(modRecord.createdAt) || now;
    var updatedAt = Number(modRecord.updatedAt) || createdAt;
    return normalizeDreamPromptModuleEntries(modRecord, modId, createdAt, updatedAt, now);
  }

  function normalizeDreamPromptModuleRecord(rawMod, fallbackNow) {
    if (!rawMod || typeof rawMod !== 'object') return null;
    var id = String(rawMod.id || '').trim();
    if (!id) return null;
    var name = String(rawMod.name == null ? '' : rawMod.name).trim();
    if (!name) return null;
    var description = String(rawMod.description == null ? '' : rawMod.description).trim();
    var now = Number(fallbackNow) || Date.now();
    var createdAt = Number(rawMod.createdAt) || now;
    var updatedAt = Number(rawMod.updatedAt) || createdAt;
    var rawContent = typeof rawMod.content === 'string' ? rawMod.content : '';
    var normalizedEntries = normalizeDreamPromptModuleEntries(rawMod, id, createdAt, updatedAt, now);
    return Object.assign({}, deepClone(rawMod), {
      id: id,
      name: name,
      description: description,
      enabled: rawMod.enabled === true,
      content: rawContent,
      entries: normalizedEntries,
      legacyContentMigrated: true,
      entryConfigMigrated: true,
      injectionPosition: normalizeDreamPromptModuleInjectionPosition(rawMod.injectionPosition),
      priority: normalizeDreamPromptModulePriority(rawMod.priority),
      createdAt: createdAt,
      updatedAt: updatedAt
    });
  }

  function createInitialDreamPromptModules() {
    var now = Date.now();
    return INITIAL_DREAM_PROMPT_MODULE_TEMPLATES.map(function(tpl, idx) {
      var ts = now + idx;
      return {
        id: generateDreamPromptModuleId(tpl.templateKey),
        templateKey: tpl.templateKey,
        isInitialTemplate: true,
        name: tpl.name,
        description: tpl.description,
        enabled: tpl.enabled === true,
        content: '',
        entries: [],
        legacyContentMigrated: true,
        entryConfigMigrated: true,
        injectionPosition: DEFAULT_DREAM_PROMPT_MODULE_INJECTION_POSITION,
        priority: DEFAULT_DREAM_PROMPT_MODULE_PRIORITY,
        createdAt: ts,
        updatedAt: ts
      };
    });
  }

  function getDreamNarrativePresetModules(presetRecord) {
    if (!presetRecord || typeof presetRecord !== 'object') return [];
    var adv = presetRecord.advancedConfig && typeof presetRecord.advancedConfig === 'object'
      ? presetRecord.advancedConfig
      : null;
    if (!adv || !Array.isArray(adv.modules)) return [];
    var now = Date.now();
    var list = [];
    var seen = {};
    for (var i = 0; i < adv.modules.length; i++) {
      var norm = normalizeDreamPromptModuleRecord(adv.modules[i], now);
      if (norm && !seen[norm.id]) {
        seen[norm.id] = true;
        list.push(norm);
      }
    }
    return list;
  }

  function getInitialBuiltinDreamNarrativePreset() {
    return {
      id: BUILTIN_DREAM_NARRATIVE_PRESET_ID,
      userId: '',
      name: '默认织梦预设',
      description: '自然叙事 · 角色互动 · 剧情推进',
      promptContent: DEFAULT_BUILTIN_DREAM_PRESET_PROMPT,
      type: 'builtin',
      isBuiltin: true,
      isCustomized: false,
      isActive: true,
      schemaVersion: 1,
      mode: 'simple',
      simpleConfig: null,
      advancedConfig: null,
      createdAt: 0,
      updatedAt: 0
    };
  }

  function getBuiltinDreamNarrativePreset() {
    return getInitialBuiltinDreamNarrativePreset();
  }

  async function getResolvedBuiltinDreamNarrativePreset(options) {
    var opts = options && typeof options === 'object' ? options : {};
    var uid = getCurrentUserId(opts.userId);
    var base = getInitialBuiltinDreamNarrativePreset();
    var overrideKey = KEYS.DREAM_BUILTIN_PRESET_OVERRIDE_PREFIX + uid;
    var saved = await dbGetConfig(overrideKey);
    if (!saved || typeof saved !== 'object') {
      return base;
    }
    var customName = String(saved.name == null ? '' : saved.name).trim();
    if (customName.length > DREAM_NARRATIVE_PRESET_NAME_MAX) {
      customName = customName.slice(0, DREAM_NARRATIVE_PRESET_NAME_MAX);
    }
    var customDesc = String(saved.description == null ? '' : saved.description).trim();
    if (customDesc.length > DREAM_NARRATIVE_PRESET_DESC_MAX) {
      customDesc = customDesc.slice(0, DREAM_NARRATIVE_PRESET_DESC_MAX);
    }
    var hasCustomPrompt = Object.prototype.hasOwnProperty.call(saved, 'promptContent');
    var customPrompt = hasCustomPrompt
      ? String(saved.promptContent == null ? '' : saved.promptContent).slice(0, DREAM_NARRATIVE_PRESET_PROMPT_MAX)
      : base.promptContent;
    return Object.assign({}, base, {
      userId: uid,
      name: customName || base.name,
      description: Object.prototype.hasOwnProperty.call(saved, 'description') ? customDesc : base.description,
      promptContent: customPrompt,
      isCustomized: true,
      updatedAt: Number(saved.updatedAt) || Date.now()
    });
  }

  async function resetBuiltinDreamNarrativePreset(options) {
    var opts = options && typeof options === 'object' ? options : {};
    var uid = getCurrentUserId(opts.userId);
    var overrideKey = KEYS.DREAM_BUILTIN_PRESET_OVERRIDE_PREFIX + uid;
    await dbDeleteConfig(overrideKey);
    return getInitialBuiltinDreamNarrativePreset();
  }

  function generateDreamNarrativePresetId() {
    return 'dream_preset_' + Date.now() + '_' + Math.random().toString(36).slice(2, 8);
  }

  function normalizeDreamNarrativePresetRecord(raw, expectedUserId) {
    if (!raw || typeof raw !== 'object') return null;
    var id = String(raw.id || '').trim();
    if (!id || id === BUILTIN_DREAM_NARRATIVE_PRESET_ID) return null;
    var recordUserId = sanitizeUserId(raw.userId);
    if (!recordUserId) return null;
    if (expectedUserId && recordUserId !== expectedUserId) return null;
    var name = String(raw.name == null ? '' : raw.name).trim();
    if (!name) return null;
    if (name.length > DREAM_NARRATIVE_PRESET_NAME_MAX) {
      name = name.slice(0, DREAM_NARRATIVE_PRESET_NAME_MAX);
    }
    var description = String(raw.description == null ? '' : raw.description).trim();
    if (description.length > DREAM_NARRATIVE_PRESET_DESC_MAX) {
      description = description.slice(0, DREAM_NARRATIVE_PRESET_DESC_MAX);
    }
    var promptContent = String(raw.promptContent == null ? '' : raw.promptContent);
    if (promptContent.length > DREAM_NARRATIVE_PRESET_PROMPT_MAX) {
      promptContent = promptContent.slice(0, DREAM_NARRATIVE_PRESET_PROMPT_MAX);
    }
    var now = Date.now();
    var createdAt = Number(raw.createdAt) || now;
    var updatedAt = Number(raw.updatedAt) || createdAt;
    var mode = raw.mode === 'advanced' ? 'advanced' : 'simple';
    return {
      id: id,
      userId: recordUserId,
      name: name,
      description: description,
      promptContent: promptContent,
      type: 'custom',
      isBuiltin: false,
      isActive: false,
      schemaVersion: Number(raw.schemaVersion) || 1,
      mode: mode,
      simpleConfig: (function() {
        if (!raw.simpleConfig || typeof raw.simpleConfig !== 'object') {
          return Object.prototype.hasOwnProperty.call(raw, 'charOnlyPlot')
            ? { charOnlyPlot: normalizeDreamCharOnlyPlot(raw.charOnlyPlot) }
            : null;
        }
        var sc = deepClone(raw.simpleConfig);
        if (Object.prototype.hasOwnProperty.call(sc, 'charOnlyPlot')) {
          sc.charOnlyPlot = normalizeDreamCharOnlyPlot(sc.charOnlyPlot);
        } else if (Object.prototype.hasOwnProperty.call(raw, 'charOnlyPlot')) {
          sc.charOnlyPlot = normalizeDreamCharOnlyPlot(raw.charOnlyPlot);
        }
        return sc;
      })(),
      advancedConfig: raw.advancedConfig && typeof raw.advancedConfig === 'object' ? deepClone(raw.advancedConfig) : null,
      createdAt: createdAt,
      updatedAt: updatedAt
    };
  }

  async function resolveValidDreamPresetForUser(presetId, uid) {
    var pid = String(presetId || '').trim();
    if (!pid || pid === BUILTIN_DREAM_NARRATIVE_PRESET_ID) {
      return await getResolvedBuiltinDreamNarrativePreset({ userId: uid });
    }
    var raw = await dbGetConfig(KEYS.DREAM_NARRATIVE_PRESET_PREFIX + pid);
    var norm = normalizeDreamNarrativePresetRecord(raw, uid);
    return norm || null;
  }

  async function getDreamStoryActivePresetId(storyIdOrSession, options) {
    var opts = options && typeof options === 'object' ? options : {};
    var uid = getCurrentUserId(opts.userId);
    var rawDreamPresetId = '';
    if (storyIdOrSession && typeof storyIdOrSession === 'object') {
      var objSid = String(storyIdOrSession.id || '').trim();
      if (objSid) {
        var savedObjStory = await getDreamStory(objSid);
        if (savedObjStory && savedObjStory.dreamPresetId) {
          rawDreamPresetId = String(savedObjStory.dreamPresetId).trim();
        }
      }
      if (!rawDreamPresetId && storyIdOrSession.dreamPresetId) {
        rawDreamPresetId = String(storyIdOrSession.dreamPresetId).trim();
      }
    } else {
      var sid = String(storyIdOrSession || '').trim();
      if (sid) {
        var savedStory = await getDreamStory(sid);
        if (savedStory && savedStory.dreamPresetId) {
          rawDreamPresetId = String(savedStory.dreamPresetId).trim();
        }
      }
    }

    if (!rawDreamPresetId || rawDreamPresetId === BUILTIN_DREAM_NARRATIVE_PRESET_ID) {
      return BUILTIN_DREAM_NARRATIVE_PRESET_ID;
    }
    var resolved = await resolveValidDreamPresetForUser(rawDreamPresetId, uid);
    return resolved ? resolved.id : BUILTIN_DREAM_NARRATIVE_PRESET_ID;
  }

  async function getDreamStoryActivePreset(storyIdOrSession, options) {
    var opts = options && typeof options === 'object' ? options : {};
    var uid = getCurrentUserId(opts.userId);
    var activeId = await getDreamStoryActivePresetId(storyIdOrSession, { userId: uid });
    var resolved = await resolveValidDreamPresetForUser(activeId, uid);
    var result = resolved ? deepClone(resolved) : await getResolvedBuiltinDreamNarrativePreset({ userId: uid });
    result.isActive = true;
    return result;
  }

  async function setDreamStoryActivePreset(storyId, presetId, options) {
    var sid = String(storyId || '').trim();
    if (!sid) {
      var storyErr = new Error('未找到当前织梦剧场');
      storyErr.code = 'STORY_NOT_FOUND';
      throw storyErr;
    }
    var opts = options && typeof options === 'object' ? options : {};
    var uid = getCurrentUserId(opts.userId);

    var targetPid = String(presetId || '').trim() || BUILTIN_DREAM_NARRATIVE_PRESET_ID;
    var targetPreset = await resolveValidDreamPresetForUser(targetPid, uid);
    if (!targetPreset) {
      var presetErr = new Error('该预设不存在或无权使用');
      presetErr.code = 'PRESET_NOT_FOUND';
      throw presetErr;
    }

    var storyKey = KEYS.DREAM_STORY_PREFIX + sid;
    var existingRaw = await dbGetConfig(storyKey);
    if (!existingRaw || typeof existingRaw !== 'object') {
      if (opts.storySession && typeof opts.storySession === 'object') {
        var savedFallback = await saveDreamStory(Object.assign({}, opts.storySession, {
          id: sid,
          dreamPresetId: targetPreset.id
        }));
        var activeObj = deepClone(targetPreset);
        activeObj.isActive = true;
        return {
          storyId: savedFallback.id,
          activePresetId: activeObj.id,
          preset: activeObj
        };
      }
      var missingStoryErr = new Error('当前织梦剧场存档不存在');
      missingStoryErr.code = 'STORY_NOT_FOUND';
      throw missingStoryErr;
    }

    var updatedStory = Object.assign({}, deepClone(existingRaw), {
      dreamPresetId: targetPreset.id,
      updatedAt: Date.now()
    });
    await dbPutConfig(storyKey, updatedStory);

    var activePresetCopy = deepClone(targetPreset);
    activePresetCopy.isActive = true;
    return {
      storyId: sid,
      activePresetId: activePresetCopy.id,
      preset: activePresetCopy
    };
  }

  async function listDreamNarrativePresets(options) {
    var opts = options && typeof options === 'object' ? options : {};
    var uid = getCurrentUserId(opts.userId);
    var activeId = BUILTIN_DREAM_NARRATIVE_PRESET_ID;
    if (opts.storyId || opts.storySession) {
      activeId = await getDreamStoryActivePresetId(opts.storyId || opts.storySession, { userId: uid });
    } else if (opts.activePresetId) {
      var validAct = await resolveValidDreamPresetForUser(opts.activePresetId, uid);
      activeId = validAct ? validAct.id : BUILTIN_DREAM_NARRATIVE_PRESET_ID;
    }

    var indexKey = KEYS.DREAM_NARRATIVE_PRESET_IDS_PREFIX + uid;
    var ids = await dbGetConfig(indexKey);
    var customList = [];
    if (Array.isArray(ids) && ids.length > 0) {
      var seen = {};
      for (var i = 0; i < ids.length; i++) {
        var pid = String(ids[i] || '').trim();
        if (!pid || pid === BUILTIN_DREAM_NARRATIVE_PRESET_ID || seen[pid]) continue;
        seen[pid] = true;
        var raw = await dbGetConfig(KEYS.DREAM_NARRATIVE_PRESET_PREFIX + pid);
        var norm = normalizeDreamNarrativePresetRecord(raw, uid);
        if (norm) {
          norm.isActive = (norm.id === activeId);
          customList.push(norm);
        }
      }
      customList.sort(function(a, b) {
        return (Number(b.createdAt) || 0) - (Number(a.createdAt) || 0);
      });
    }
    var builtinItem = await getResolvedBuiltinDreamNarrativePreset({ userId: uid });
    builtinItem.isActive = (activeId === BUILTIN_DREAM_NARRATIVE_PRESET_ID);
    return [builtinItem].concat(deepClone(customList));
  }

  async function getDreamNarrativePreset(presetId, options) {
    var opts = options && typeof options === 'object' ? options : {};
    var uid = getCurrentUserId(opts.userId);
    var activeId = BUILTIN_DREAM_NARRATIVE_PRESET_ID;
    if (opts.storyId || opts.storySession) {
      activeId = await getDreamStoryActivePresetId(opts.storyId || opts.storySession, { userId: uid });
    } else if (opts.activePresetId) {
      var validAct = await resolveValidDreamPresetForUser(opts.activePresetId, uid);
      activeId = validAct ? validAct.id : BUILTIN_DREAM_NARRATIVE_PRESET_ID;
    }

    var pid = String(presetId || '').trim();
    if (!pid || pid === BUILTIN_DREAM_NARRATIVE_PRESET_ID) {
      var builtinObj = await getResolvedBuiltinDreamNarrativePreset({ userId: uid });
      builtinObj.isActive = (activeId === BUILTIN_DREAM_NARRATIVE_PRESET_ID);
      return builtinObj;
    }
    var raw = await dbGetConfig(KEYS.DREAM_NARRATIVE_PRESET_PREFIX + pid);
    var norm = normalizeDreamNarrativePresetRecord(raw, uid);
    if (!norm) return null;
    norm.isActive = (norm.id === activeId);
    return deepClone(norm);
  }

  function validateDreamNarrativePresetBasicInfo(input) {
    var src = input && typeof input === 'object' ? input : {};
    var name = String(src.name == null ? '' : src.name).trim();
    if (!name) {
      var emptyErr = new Error('请输入预设名称');
      emptyErr.code = 'EMPTY_NAME';
      throw emptyErr;
    }
    if (name.length > DREAM_NARRATIVE_PRESET_NAME_MAX) {
      var nameLongErr = new Error('预设名称最多 ' + DREAM_NARRATIVE_PRESET_NAME_MAX + ' 个字符');
      nameLongErr.code = 'NAME_TOO_LONG';
      throw nameLongErr;
    }
    var description = String(src.description == null ? '' : src.description).trim();
    if (description.length > DREAM_NARRATIVE_PRESET_DESC_MAX) {
      var descLongErr = new Error('预设简介最多 ' + DREAM_NARRATIVE_PRESET_DESC_MAX + ' 个字符');
      descLongErr.code = 'DESC_TOO_LONG';
      throw descLongErr;
    }
    var hasPromptContent = Object.prototype.hasOwnProperty.call(src, 'promptContent');
    var promptContent = hasPromptContent ? String(src.promptContent == null ? '' : src.promptContent) : '';
    if (promptContent.length > DREAM_NARRATIVE_PRESET_PROMPT_MAX) {
      var promptLongErr = new Error('预设提示词内容最多 ' + DREAM_NARRATIVE_PRESET_PROMPT_MAX + ' 个字符');
      promptLongErr.code = 'PROMPT_TOO_LONG';
      throw promptLongErr;
    }
    var result = {
      name: name,
      description: description
    };
    if (hasPromptContent) {
      result.promptContent = promptContent;
    }
    return result;
  }

  async function createDreamNarrativePreset(input, options) {
    var src = input && typeof input === 'object' ? input : {};
    var opts = options && typeof options === 'object' ? options : {};
    var uid = getCurrentUserId(opts.userId || src.userId);
    var validated = validateDreamNarrativePresetBasicInfo(src);

    var now = Date.now();
    var presetId = generateDreamNarrativePresetId();
    while (presetId === BUILTIN_DREAM_NARRATIVE_PRESET_ID) {
      presetId = generateDreamNarrativePresetId();
    }

    var record = {
      id: presetId,
      userId: uid,
      name: validated.name,
      description: validated.description,
      promptContent: typeof validated.promptContent === 'string' ? validated.promptContent : '',
      type: 'custom',
      isBuiltin: false,
      isActive: false,
      schemaVersion: 1,
      mode: src.mode === 'advanced' ? 'advanced' : 'simple',
      simpleConfig: (function() {
        var sc = (src.simpleConfig && typeof src.simpleConfig === 'object') ? deepClone(src.simpleConfig) : {};
        if (Object.prototype.hasOwnProperty.call(sc, 'charOnlyPlot')) {
          sc.charOnlyPlot = normalizeDreamCharOnlyPlot(sc.charOnlyPlot);
        } else if (Object.prototype.hasOwnProperty.call(src, 'charOnlyPlot')) {
          sc.charOnlyPlot = normalizeDreamCharOnlyPlot(src.charOnlyPlot);
        } else {
          sc.charOnlyPlot = DEFAULT_DREAM_CHAR_ONLY_PLOT;
        }
        return sc;
      })(),
      advancedConfig: null,
      createdAt: now,
      updatedAt: now
    };

    await dbPutConfig(KEYS.DREAM_NARRATIVE_PRESET_PREFIX + presetId, record);

    var indexKey = KEYS.DREAM_NARRATIVE_PRESET_IDS_PREFIX + uid;
    var existingIds = await dbGetConfig(indexKey);
    var nextIds = Array.isArray(existingIds) ? existingIds.slice() : [];
    nextIds = nextIds.filter(function(item) {
      var clean = String(item || '').trim();
      return clean && clean !== presetId && clean !== BUILTIN_DREAM_NARRATIVE_PRESET_ID;
    });
    nextIds.unshift(presetId);
    await dbPutConfig(indexKey, nextIds);

    return deepClone(record);
  }

  async function updateDreamNarrativePresetBasicInfo(presetId, patch, options) {
    var pid = String(presetId || '').trim();
    var opts = options && typeof options === 'object' ? options : {};
    var uid = getCurrentUserId(opts.userId);
    var validated = validateDreamNarrativePresetBasicInfo(patch);

    if (!pid || pid === BUILTIN_DREAM_NARRATIVE_PRESET_ID) {
      var currentBuiltin = await getResolvedBuiltinDreamNarrativePreset({ userId: uid });
      var nextPrompt = Object.prototype.hasOwnProperty.call(validated, 'promptContent')
        ? validated.promptContent
        : currentBuiltin.promptContent;
      var overrideRecord = {
        id: BUILTIN_DREAM_NARRATIVE_PRESET_ID,
        userId: uid,
        name: validated.name,
        description: validated.description,
        promptContent: nextPrompt,
        updatedAt: Date.now()
      };
      await dbPutConfig(KEYS.DREAM_BUILTIN_PRESET_OVERRIDE_PREFIX + uid, overrideRecord);
      return await getResolvedBuiltinDreamNarrativePreset({ userId: uid });
    }

    var storageKey = KEYS.DREAM_NARRATIVE_PRESET_PREFIX + pid;
    var existingRaw = await dbGetConfig(storageKey);
    if (!existingRaw || typeof existingRaw !== 'object') {
      var missingErr = new Error('未找到对应的自定义预设');
      missingErr.code = 'NOT_FOUND';
      throw missingErr;
    }
    if (existingRaw.type === 'builtin' || existingRaw.isBuiltin === true || existingRaw.id === BUILTIN_DREAM_NARRATIVE_PRESET_ID) {
      var currentBuiltinObj = await getResolvedBuiltinDreamNarrativePreset({ userId: uid });
      var nextBuiltinPrompt = Object.prototype.hasOwnProperty.call(validated, 'promptContent')
        ? validated.promptContent
        : currentBuiltinObj.promptContent;
      await dbPutConfig(KEYS.DREAM_BUILTIN_PRESET_OVERRIDE_PREFIX + uid, {
        id: BUILTIN_DREAM_NARRATIVE_PRESET_ID,
        userId: uid,
        name: validated.name,
        description: validated.description,
        promptContent: nextBuiltinPrompt,
        updatedAt: Date.now()
      });
      return await getResolvedBuiltinDreamNarrativePreset({ userId: uid });
    }
    var ownerUid = sanitizeUserId(existingRaw.userId);
    if (!ownerUid || ownerUid !== uid) {
      var forbiddenErr = new Error('无权编辑其他用户的预设');
      forbiddenErr.code = 'FORBIDDEN';
      throw forbiddenErr;
    }

    var existingCreatedAt = Number(existingRaw.createdAt) || Date.now();
    var nextUpdatedAt = Math.max(Date.now(), existingCreatedAt);
    var nextCustomPrompt = Object.prototype.hasOwnProperty.call(validated, 'promptContent')
      ? validated.promptContent
      : String(existingRaw.promptContent == null ? '' : existingRaw.promptContent);
    var updatedRecord = Object.assign({}, deepClone(existingRaw), {
      id: String(existingRaw.id || pid),
      userId: ownerUid,
      type: 'custom',
      isBuiltin: false,
      createdAt: existingCreatedAt,
      name: validated.name,
      description: validated.description,
      promptContent: nextCustomPrompt,
      updatedAt: nextUpdatedAt
    });

    await dbPutConfig(storageKey, updatedRecord);
    return deepClone(updatedRecord);
  }

  function normalizeDreamWritingStyleIntensity(val) {
    var clean = String(val || '').trim().toLowerCase();
    if (clean === 'light' || clean === 'medium' || clean === 'strong') {
      return clean;
    }
    return DEFAULT_DREAM_WRITING_STYLE_INTENSITY;
  }

  function generateDreamWritingStyleId() {
    return 'dream_style_' + Date.now() + '_' + Math.random().toString(36).slice(2, 8);
  }

  function normalizeDreamWritingStyleItem(raw, fallbackNow) {
    if (!raw || typeof raw !== 'object') return null;
    var id = String(raw.id || '').trim();
    var name = String(raw.name == null ? '' : raw.name).trim();
    var prompt = String(raw.prompt == null ? '' : raw.prompt).trim();
    if (!id || !name || !prompt) return null;
    if (name.length > DREAM_WRITING_STYLE_NAME_MAX) {
      name = name.slice(0, DREAM_WRITING_STYLE_NAME_MAX);
    }
    var description = String(raw.description == null ? '' : raw.description).trim();
    if (description.length > DREAM_WRITING_STYLE_DESC_MAX) {
      description = description.slice(0, DREAM_WRITING_STYLE_DESC_MAX);
    }
    if (prompt.length > DREAM_WRITING_STYLE_PROMPT_MAX) {
      prompt = prompt.slice(0, DREAM_WRITING_STYLE_PROMPT_MAX);
    }
    var now = Number(fallbackNow) || Date.now();
    var createdAt = Number(raw.createdAt) || now;
    var updatedAt = Number(raw.updatedAt) || createdAt;
    return {
      id: id,
      name: name,
      description: description,
      prompt: prompt,
      createdAt: createdAt,
      updatedAt: updatedAt
    };
  }

  function validateDreamWritingStyleInput(input) {
    var src = input && typeof input === 'object' ? input : {};
    var name = String(src.name == null ? '' : src.name).trim();
    if (!name) {
      var emptyNameErr = new Error('请输入文风名称');
      emptyNameErr.code = 'EMPTY_NAME';
      throw emptyNameErr;
    }
    if (name.length > DREAM_WRITING_STYLE_NAME_MAX) {
      var nameLongErr = new Error('文风名称最多 ' + DREAM_WRITING_STYLE_NAME_MAX + ' 个字符');
      nameLongErr.code = 'NAME_TOO_LONG';
      throw nameLongErr;
    }
    var description = String(src.description == null ? '' : src.description).trim();
    if (description.length > DREAM_WRITING_STYLE_DESC_MAX) {
      var descLongErr = new Error('文风描述最多 ' + DREAM_WRITING_STYLE_DESC_MAX + ' 个字符');
      descLongErr.code = 'DESC_TOO_LONG';
      throw descLongErr;
    }
    var prompt = String(src.prompt == null ? '' : src.prompt).trim();
    if (!prompt) {
      var emptyPromptErr = new Error('请输入自定义文风提示词内容');
      emptyPromptErr.code = 'EMPTY_PROMPT';
      throw emptyPromptErr;
    }
    if (prompt.length > DREAM_WRITING_STYLE_PROMPT_MAX) {
      var promptLongErr = new Error('文风提示词最多 ' + DREAM_WRITING_STYLE_PROMPT_MAX + ' 个字符');
      promptLongErr.code = 'PROMPT_TOO_LONG';
      throw promptLongErr;
    }
    return {
      name: name,
      description: description,
      prompt: prompt
    };
  }

  function normalizeDreamWritingStyleConfig(raw, replyLengthConfig) {
    var src = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
    var normalizedLen = normalizeDreamReplyLengthConfig(replyLengthConfig || src.replyLengthConfig);
    var styleSelections = {};
    if (src.styleSelections && typeof src.styleSelections === 'object' && !Array.isArray(src.styleSelections)) {
      var selKeys = Object.keys(src.styleSelections);
      for (var i = 0; i < selKeys.length; i++) {
        var sid = String(selKeys[i] || '').trim();
        var item = src.styleSelections[selKeys[i]];
        if (!sid || !item || typeof item !== 'object') continue;
        styleSelections[sid] = {
          enabled: !!item.enabled,
          intensity: normalizeDreamWritingStyleIntensity(item.intensity)
        };
      }
    }
    var enabledStylesSnapshot = [];
    var snapSeen = {};
    if (Array.isArray(src.enabledStylesSnapshot)) {
      for (var j = 0; j < src.enabledStylesSnapshot.length; j++) {
        var snap = src.enabledStylesSnapshot[j];
        var normSnap = normalizeDreamWritingStyleItem(snap);
        if (!normSnap || snapSeen[normSnap.id]) continue;
        snapSeen[normSnap.id] = true;
        enabledStylesSnapshot.push({
          id: normSnap.id,
          name: normSnap.name,
          description: normSnap.description,
          prompt: normSnap.prompt,
          intensity: normalizeDreamWritingStyleIntensity(snap.intensity)
        });
      }
    }
    return {
      narrativeMode: 'immersive-story',
      replyLengthConfig: normalizedLen,
      styleSelections: styleSelections,
      enabledStylesSnapshot: enabledStylesSnapshot
    };
  }

  async function listDreamWritingStyles(options) {
    var opts = options && typeof options === 'object' ? options : {};
    var uid = getCurrentUserId(opts.userId);
    var listKey = KEYS.DREAM_WRITING_STYLES_PREFIX + uid;
    var initKey = KEYS.DREAM_WRITING_STYLES_INIT_PREFIX + uid;
    var rawList = await dbGetConfig(listKey);
    var alreadyInit = await dbGetConfig(initKey);

    if (!Array.isArray(rawList) && !alreadyInit) {
      var now = Date.now();
      var seeded = DEFAULT_DREAM_WRITING_STYLE_STARTERS.map(function(item, idx) {
        return {
          id: item.id,
          name: item.name,
          description: item.description,
          prompt: item.prompt,
          createdAt: now - (DEFAULT_DREAM_WRITING_STYLE_STARTERS.length - idx) * 1000,
          updatedAt: now - (DEFAULT_DREAM_WRITING_STYLE_STARTERS.length - idx) * 1000
        };
      });
      await dbPutConfig(listKey, seeded);
      await dbPutConfig(initKey, true);
      return deepClone(seeded);
    }

    var safeList = Array.isArray(rawList) ? rawList : [];
    var seen = {};
    var out = [];
    for (var i = 0; i < safeList.length; i++) {
      var norm = normalizeDreamWritingStyleItem(safeList[i]);
      if (!norm || seen[norm.id]) continue;
      seen[norm.id] = true;
      out.push(norm);
    }
    return deepClone(out);
  }

  async function createDreamWritingStyle(input, options) {
    var opts = options && typeof options === 'object' ? options : {};
    var uid = getCurrentUserId(opts.userId);
    var validated = validateDreamWritingStyleInput(input);
    var existing = await listDreamWritingStyles({ userId: uid });
    var now = Date.now();
    var newId = generateDreamWritingStyleId();
    while (existing.some(function(item) { return item && item.id === newId; })) {
      newId = generateDreamWritingStyleId();
    }
    var record = {
      id: newId,
      name: validated.name,
      description: validated.description,
      prompt: validated.prompt,
      createdAt: now,
      updatedAt: now
    };
    existing.push(record);
    await dbPutConfig(KEYS.DREAM_WRITING_STYLES_PREFIX + uid, existing);
    await dbPutConfig(KEYS.DREAM_WRITING_STYLES_INIT_PREFIX + uid, true);
    return deepClone(record);
  }

  async function updateDreamWritingStyle(styleId, patch, options) {
    var sid = String(styleId || '').trim();
    if (!sid) {
      var err = new Error('未找到对应的自定义文风');
      err.code = 'NOT_FOUND';
      throw err;
    }
    var opts = options && typeof options === 'object' ? options : {};
    var uid = getCurrentUserId(opts.userId);
    var validated = validateDreamWritingStyleInput(patch);
    var existing = await listDreamWritingStyles({ userId: uid });
    var foundIdx = -1;
    for (var i = 0; i < existing.length; i++) {
      if (existing[i] && existing[i].id === sid) {
        foundIdx = i;
        break;
      }
    }
    if (foundIdx === -1) {
      var missingErr = new Error('未找到对应的自定义文风');
      missingErr.code = 'NOT_FOUND';
      throw missingErr;
    }
    var prev = existing[foundIdx];
    var updated = {
      id: prev.id,
      name: validated.name,
      description: validated.description,
      prompt: validated.prompt,
      createdAt: Number(prev.createdAt) || Date.now(),
      updatedAt: Date.now()
    };
    existing[foundIdx] = updated;
    await dbPutConfig(KEYS.DREAM_WRITING_STYLES_PREFIX + uid, existing);
    return deepClone(updated);
  }

  async function deleteDreamWritingStyle(styleId, options) {
    var sid = String(styleId || '').trim();
    if (!sid) return false;
    var opts = options && typeof options === 'object' ? options : {};
    var uid = getCurrentUserId(opts.userId);
    var existing = await listDreamWritingStyles({ userId: uid });
    var next = existing.filter(function(item) { return item && item.id !== sid; });
    await dbPutConfig(KEYS.DREAM_WRITING_STYLES_PREFIX + uid, next);
    await dbPutConfig(KEYS.DREAM_WRITING_STYLES_INIT_PREFIX + uid, true);
    return next.length !== existing.length;
  }

  function resolveDreamStoryActiveWritingStyles(storySession, stylesLibrary) {
    var cfg = normalizeDreamWritingStyleConfig(
      storySession && storySession.writingStyleConfig,
      storySession && storySession.replyLengthConfig
    );
    var selections = cfg.styleSelections || {};
    var lib = Array.isArray(stylesLibrary) ? stylesLibrary : [];
    var libMap = {};
    for (var i = 0; i < lib.length; i++) {
      if (lib[i] && lib[i].id) {
        libMap[lib[i].id] = lib[i];
      }
    }
    var result = [];
    var seen = {};
    // 1) Resolve from live style library in library order
    for (var j = 0; j < lib.length; j++) {
      var st = lib[j];
      if (!st || !st.id || seen[st.id]) continue;
      var sel = selections[st.id];
      if (sel && sel.enabled === true) {
        seen[st.id] = true;
        result.push({
          id: st.id,
          name: st.name,
          description: st.description || '',
          prompt: st.prompt,
          intensity: normalizeDreamWritingStyleIntensity(sel.intensity)
        });
      }
    }
    // 2) Fallback to portable snapshot for imported styles not in current library
    var snaps = Array.isArray(cfg.enabledStylesSnapshot) ? cfg.enabledStylesSnapshot : [];
    for (var k = 0; k < snaps.length; k++) {
      var snap = snaps[k];
      if (!snap || !snap.id || seen[snap.id] || libMap[snap.id]) continue;
      var snapSel = selections[snap.id];
      if (!snapSel || snapSel.enabled !== false) {
        seen[snap.id] = true;
        result.push({
          id: snap.id,
          name: snap.name,
          description: snap.description || '',
          prompt: snap.prompt,
          intensity: normalizeDreamWritingStyleIntensity((snapSel && snapSel.intensity) || snap.intensity)
        });
      }
    }
    return result;
  }

  async function updateDreamNarrativePresetSimpleSettings(presetId, simplePatch, options) {
    var pid = String(presetId || '').trim();
    if (!pid || pid === BUILTIN_DREAM_NARRATIVE_PRESET_ID) {
      var builtinErr = new Error('内置默认预设不支持编辑');
      builtinErr.code = 'BUILTIN_READONLY';
      throw builtinErr;
    }
    var patchSrc = simplePatch && typeof simplePatch === 'object' ? simplePatch : {};
    var validatedPatch = {};
    if (Object.prototype.hasOwnProperty.call(patchSrc, 'narrativeStyle')) {
      validatedPatch.narrativeStyle = validateDreamNarrativeStyle(patchSrc.narrativeStyle);
    }
    if (Object.prototype.hasOwnProperty.call(patchSrc, 'storyPacing')) {
      validatedPatch.storyPacing = validateDreamStoryPacing(patchSrc.storyPacing);
    }
    if (Object.prototype.hasOwnProperty.call(patchSrc, 'detailLevel')) {
      validatedPatch.detailLevel = validateDreamDetailLevel(patchSrc.detailLevel);
    }
    if (Object.prototype.hasOwnProperty.call(patchSrc, 'interactionStyle')) {
      validatedPatch.interactionStyle = validateDreamInteractionStyle(patchSrc.interactionStyle);
    }
    if (Object.prototype.hasOwnProperty.call(patchSrc, 'charOnlyPlot')) {
      validatedPatch.charOnlyPlot = normalizeDreamCharOnlyPlot(patchSrc.charOnlyPlot);
    }
    var opts = options && typeof options === 'object' ? options : {};
    var uid = getCurrentUserId(opts.userId);

    var storageKey = KEYS.DREAM_NARRATIVE_PRESET_PREFIX + pid;
    var existingRaw = await dbGetConfig(storageKey);
    if (!existingRaw || typeof existingRaw !== 'object') {
      var missingErr = new Error('未找到对应的自定义预设');
      missingErr.code = 'NOT_FOUND';
      throw missingErr;
    }
    if (existingRaw.type === 'builtin' || existingRaw.isBuiltin === true || existingRaw.id === BUILTIN_DREAM_NARRATIVE_PRESET_ID) {
      var readonlyErr = new Error('内置默认预设不支持编辑');
      readonlyErr.code = 'BUILTIN_READONLY';
      throw readonlyErr;
    }
    var ownerUid = sanitizeUserId(existingRaw.userId);
    if (!ownerUid || ownerUid !== uid) {
      var forbiddenErr = new Error('无权编辑其他用户的预设');
      forbiddenErr.code = 'FORBIDDEN';
      throw forbiddenErr;
    }

    var existingCreatedAt = Number(existingRaw.createdAt) || Date.now();
    var nextUpdatedAt = Math.max(Date.now(), existingCreatedAt);
    var existingSimpleConfig = existingRaw.simpleConfig && typeof existingRaw.simpleConfig === 'object'
      ? deepClone(existingRaw.simpleConfig)
      : {};
    var nextSimpleConfig = Object.assign({}, existingSimpleConfig, validatedPatch);

    var updatedRecord = Object.assign({}, deepClone(existingRaw), {
      id: String(existingRaw.id || pid),
      userId: ownerUid,
      type: 'custom',
      isBuiltin: false,
      createdAt: existingCreatedAt,
      simpleConfig: nextSimpleConfig,
      updatedAt: nextUpdatedAt
    });

    await dbPutConfig(storageKey, updatedRecord);
    return deepClone(updatedRecord);
  }

  async function updateDreamNarrativePresetNarrativeStyle(presetId, narrativeStyle, options) {
    return updateDreamNarrativePresetSimpleSettings(presetId, { narrativeStyle: narrativeStyle }, options);
  }

  async function updateDreamNarrativePresetStoryPacing(presetId, storyPacing, options) {
    return updateDreamNarrativePresetSimpleSettings(presetId, { storyPacing: storyPacing }, options);
  }

  async function updateDreamNarrativePresetDetailLevel(presetId, detailLevel, options) {
    return updateDreamNarrativePresetSimpleSettings(presetId, { detailLevel: detailLevel }, options);
  }

  async function updateDreamNarrativePresetInteractionStyle(presetId, interactionStyle, options) {
    return updateDreamNarrativePresetSimpleSettings(presetId, { interactionStyle: interactionStyle }, options);
  }

  async function updateDreamNarrativePresetCharOnlyPlot(presetId, charOnlyPlot, options) {
    return updateDreamNarrativePresetSimpleSettings(presetId, { charOnlyPlot: charOnlyPlot }, options);
  }

  async function ensureDreamNarrativePresetAdvancedModules(presetId, options) {
    var pid = String(presetId || '').trim();
    if (!pid || pid === BUILTIN_DREAM_NARRATIVE_PRESET_ID) {
      var builtinErr = new Error('内置默认预设不支持编辑');
      builtinErr.code = 'BUILTIN_READONLY';
      throw builtinErr;
    }
    var opts = options && typeof options === 'object' ? options : {};
    var uid = getCurrentUserId(opts.userId);

    var storageKey = KEYS.DREAM_NARRATIVE_PRESET_PREFIX + pid;
    var existingRaw = await dbGetConfig(storageKey);
    if (!existingRaw || typeof existingRaw !== 'object') {
      var missingErr = new Error('未找到对应的自定义预设');
      missingErr.code = 'NOT_FOUND';
      throw missingErr;
    }
    if (existingRaw.type === 'builtin' || existingRaw.isBuiltin === true || existingRaw.id === BUILTIN_DREAM_NARRATIVE_PRESET_ID) {
      var readonlyErr = new Error('内置默认预设不支持编辑');
      readonlyErr.code = 'BUILTIN_READONLY';
      throw readonlyErr;
    }
    var ownerUid = sanitizeUserId(existingRaw.userId);
    if (!ownerUid || ownerUid !== uid) {
      var forbiddenErr = new Error('无权编辑其他用户的预设');
      forbiddenErr.code = 'FORBIDDEN';
      throw forbiddenErr;
    }

    var existingAdv = existingRaw.advancedConfig && typeof existingRaw.advancedConfig === 'object'
      ? deepClone(existingRaw.advancedConfig)
      : null;
    if (existingAdv && existingAdv.modulesInitialized === true && Array.isArray(existingAdv.modules)) {
      var existingModules = getDreamNarrativePresetModules(existingRaw);
      return {
        initialized: false,
        preset: deepClone(existingRaw),
        modules: deepClone(existingModules)
      };
    }

    var existingCreatedAt = Number(existingRaw.createdAt) || Date.now();
    var nextUpdatedAt = Math.max(Date.now(), existingCreatedAt);
    var initialModules = createInitialDreamPromptModules();
    var nextAdvancedConfig = Object.assign({}, existingAdv || {}, {
      modulesInitialized: true,
      modules: initialModules
    });

    var updatedRecord = Object.assign({}, deepClone(existingRaw), {
      id: String(existingRaw.id || pid),
      userId: ownerUid,
      type: 'custom',
      isBuiltin: false,
      createdAt: existingCreatedAt,
      advancedConfig: nextAdvancedConfig,
      updatedAt: nextUpdatedAt
    });

    await dbPutConfig(storageKey, updatedRecord);
    return {
      initialized: true,
      preset: deepClone(updatedRecord),
      modules: deepClone(initialModules)
    };
  }

  async function setDreamNarrativePresetModuleEnabled(presetId, moduleId, enabled, options) {
    var pid = String(presetId || '').trim();
    if (!pid || pid === BUILTIN_DREAM_NARRATIVE_PRESET_ID) {
      var builtinErr = new Error('内置默认预设不支持编辑');
      builtinErr.code = 'BUILTIN_READONLY';
      throw builtinErr;
    }
    var mid = String(moduleId || '').trim();
    if (!mid) {
      var idErr = new Error('未找到对应的提示词模块');
      idErr.code = 'MODULE_NOT_FOUND';
      throw idErr;
    }
    var opts = options && typeof options === 'object' ? options : {};
    var uid = getCurrentUserId(opts.userId);

    var storageKey = KEYS.DREAM_NARRATIVE_PRESET_PREFIX + pid;
    var existingRaw = await dbGetConfig(storageKey);
    if (!existingRaw || typeof existingRaw !== 'object') {
      var missingErr = new Error('未找到对应的自定义预设');
      missingErr.code = 'NOT_FOUND';
      throw missingErr;
    }
    if (existingRaw.type === 'builtin' || existingRaw.isBuiltin === true || existingRaw.id === BUILTIN_DREAM_NARRATIVE_PRESET_ID) {
      var readonlyErr = new Error('内置默认预设不支持编辑');
      readonlyErr.code = 'BUILTIN_READONLY';
      throw readonlyErr;
    }
    var ownerUid = sanitizeUserId(existingRaw.userId);
    if (!ownerUid || ownerUid !== uid) {
      var forbiddenErr = new Error('无权编辑其他用户的预设');
      forbiddenErr.code = 'FORBIDDEN';
      throw forbiddenErr;
    }

    var existingAdv = existingRaw.advancedConfig && typeof existingRaw.advancedConfig === 'object'
      ? deepClone(existingRaw.advancedConfig)
      : {};
    var currentModules = Array.isArray(existingAdv.modules)
      ? getDreamNarrativePresetModules(existingRaw)
      : createInitialDreamPromptModules();

    var now = Date.now();
    var targetModule = null;
    var nextModules = currentModules.map(function(mod) {
      if (mod.id === mid) {
        var nextMod = Object.assign({}, deepClone(mod), {
          enabled: !!enabled,
          updatedAt: now
        });
        targetModule = nextMod;
        return nextMod;
      }
      return mod;
    });

    if (!targetModule) {
      var notFoundModErr = new Error('未找到对应的提示词模块');
      notFoundModErr.code = 'MODULE_NOT_FOUND';
      throw notFoundModErr;
    }

    var existingCreatedAt = Number(existingRaw.createdAt) || now;
    var nextUpdatedAt = Math.max(now, existingCreatedAt);
    var nextAdvancedConfig = Object.assign({}, existingAdv, {
      modulesInitialized: true,
      modules: nextModules
    });

    var updatedRecord = Object.assign({}, deepClone(existingRaw), {
      id: String(existingRaw.id || pid),
      userId: ownerUid,
      type: 'custom',
      isBuiltin: false,
      createdAt: existingCreatedAt,
      advancedConfig: nextAdvancedConfig,
      updatedAt: nextUpdatedAt
    });

    await dbPutConfig(storageKey, updatedRecord);
    return {
      preset: deepClone(updatedRecord),
      module: deepClone(targetModule),
      modules: deepClone(nextModules)
    };
  }

  function validateDreamPromptModuleInput(input) {
    var src = input && typeof input === 'object' ? input : {};
    var name = String(src.name == null ? '' : src.name).trim();
    if (!name) {
      var emptyNameErr = new Error('请输入模块名称');
      emptyNameErr.code = 'EMPTY_MODULE_NAME';
      throw emptyNameErr;
    }
    if (name.length > DREAM_PROMPT_MODULE_NAME_MAX) {
      var longNameErr = new Error('模块名称最多 ' + DREAM_PROMPT_MODULE_NAME_MAX + ' 个字符');
      longNameErr.code = 'MODULE_NAME_TOO_LONG';
      throw longNameErr;
    }
    var description = String(src.description == null ? '' : src.description).trim();
    if (description.length > DREAM_PROMPT_MODULE_DESC_MAX) {
      var longDescErr = new Error('模块说明最多 ' + DREAM_PROMPT_MODULE_DESC_MAX + ' 个字符');
      longDescErr.code = 'MODULE_DESC_TOO_LONG';
      throw longDescErr;
    }
    var rawContent = String(src.content == null ? '' : src.content);
    if (!rawContent.trim()) {
      var emptyContentErr = new Error('请输入提示词内容');
      emptyContentErr.code = 'EMPTY_MODULE_CONTENT';
      throw emptyContentErr;
    }
    if (rawContent.length > DREAM_PROMPT_MODULE_CONTENT_MAX) {
      var longContentErr = new Error('提示词内容最多 ' + DREAM_PROMPT_MODULE_CONTENT_MAX + ' 个字符');
      longContentErr.code = 'MODULE_CONTENT_TOO_LONG';
      throw longContentErr;
    }
    return {
      name: name,
      description: description,
      content: rawContent
    };
  }

  async function createDreamNarrativePresetModule(presetId, input, options) {
    var pid = String(presetId || '').trim();
    if (!pid || pid === BUILTIN_DREAM_NARRATIVE_PRESET_ID) {
      var builtinErr = new Error('内置默认预设不支持编辑');
      builtinErr.code = 'BUILTIN_READONLY';
      throw builtinErr;
    }
    var validated = validateDreamPromptModuleInput(input);
    var opts = options && typeof options === 'object' ? options : {};
    var uid = getCurrentUserId(opts.userId);

    var storageKey = KEYS.DREAM_NARRATIVE_PRESET_PREFIX + pid;
    var existingRaw = await dbGetConfig(storageKey);
    if (!existingRaw || typeof existingRaw !== 'object') {
      var missingErr = new Error('未找到对应的自定义预设');
      missingErr.code = 'NOT_FOUND';
      throw missingErr;
    }
    if (existingRaw.type === 'builtin' || existingRaw.isBuiltin === true || existingRaw.id === BUILTIN_DREAM_NARRATIVE_PRESET_ID) {
      var readonlyErr = new Error('内置默认预设不支持编辑');
      readonlyErr.code = 'BUILTIN_READONLY';
      throw readonlyErr;
    }
    var ownerUid = sanitizeUserId(existingRaw.userId);
    if (!ownerUid || ownerUid !== uid) {
      var forbiddenErr = new Error('无权编辑其他用户的预设');
      forbiddenErr.code = 'FORBIDDEN';
      throw forbiddenErr;
    }

    var existingAdv = existingRaw.advancedConfig && typeof existingRaw.advancedConfig === 'object'
      ? deepClone(existingRaw.advancedConfig)
      : {};
    var currentModules = (existingAdv.modulesInitialized === true && Array.isArray(existingAdv.modules))
      ? getDreamNarrativePresetModules(existingRaw)
      : createInitialDreamPromptModules();

    var existingIdSet = {};
    for (var i = 0; i < currentModules.length; i++) {
      existingIdSet[currentModules[i].id] = true;
    }
    var newModId = generateDreamPromptModuleId('custom');
    while (existingIdSet[newModId]) {
      newModId = generateDreamPromptModuleId('custom');
    }

    var now = Date.now();
    var initialEntries = validated.content.trim()
      ? [{
          id: generateDreamPromptEntryId(),
          title: validated.name.slice(0, DREAM_PROMPT_ENTRY_TITLE_MAX),
          content: validated.content,
          enabled: true,
          injectionPosition: DEFAULT_DREAM_PROMPT_MODULE_INJECTION_POSITION,
          priority: DEFAULT_DREAM_PROMPT_MODULE_PRIORITY,
          createdAt: now,
          updatedAt: now
        }]
      : [];
    var newModule = {
      id: newModId,
      isInitialTemplate: false,
      name: validated.name,
      description: validated.description,
      content: validated.content,
      entries: initialEntries,
      legacyContentMigrated: true,
      entryConfigMigrated: true,
      enabled: true,
      injectionPosition: DEFAULT_DREAM_PROMPT_MODULE_INJECTION_POSITION,
      priority: DEFAULT_DREAM_PROMPT_MODULE_PRIORITY,
      createdAt: now,
      updatedAt: now
    };
    var nextModules = currentModules.concat([newModule]);

    var existingCreatedAt = Number(existingRaw.createdAt) || now;
    var nextUpdatedAt = Math.max(now, existingCreatedAt);
    var nextAdvancedConfig = Object.assign({}, existingAdv, {
      modulesInitialized: true,
      modules: nextModules
    });

    var updatedRecord = Object.assign({}, deepClone(existingRaw), {
      id: String(existingRaw.id || pid),
      userId: ownerUid,
      type: 'custom',
      isBuiltin: false,
      createdAt: existingCreatedAt,
      advancedConfig: nextAdvancedConfig,
      updatedAt: nextUpdatedAt
    });

    await dbPutConfig(storageKey, updatedRecord);
    return {
      preset: deepClone(updatedRecord),
      module: deepClone(newModule),
      modules: deepClone(nextModules)
    };
  }

  async function updateDreamNarrativePresetModule(presetId, moduleId, patch, options) {
    var pid = String(presetId || '').trim();
    if (!pid || pid === BUILTIN_DREAM_NARRATIVE_PRESET_ID) {
      var builtinErr = new Error('内置默认预设不支持编辑');
      builtinErr.code = 'BUILTIN_READONLY';
      throw builtinErr;
    }
    var mid = String(moduleId || '').trim();
    if (!mid) {
      var idErr = new Error('未找到对应的提示词模块');
      idErr.code = 'MODULE_NOT_FOUND';
      throw idErr;
    }
    var validated = validateDreamPromptModuleInput(patch);
    var opts = options && typeof options === 'object' ? options : {};
    var uid = getCurrentUserId(opts.userId);

    var storageKey = KEYS.DREAM_NARRATIVE_PRESET_PREFIX + pid;
    var existingRaw = await dbGetConfig(storageKey);
    if (!existingRaw || typeof existingRaw !== 'object') {
      var missingErr = new Error('未找到对应的自定义预设');
      missingErr.code = 'NOT_FOUND';
      throw missingErr;
    }
    if (existingRaw.type === 'builtin' || existingRaw.isBuiltin === true || existingRaw.id === BUILTIN_DREAM_NARRATIVE_PRESET_ID) {
      var readonlyErr = new Error('内置默认预设不支持编辑');
      readonlyErr.code = 'BUILTIN_READONLY';
      throw readonlyErr;
    }
    var ownerUid = sanitizeUserId(existingRaw.userId);
    if (!ownerUid || ownerUid !== uid) {
      var forbiddenErr = new Error('无权编辑其他用户的预设');
      forbiddenErr.code = 'FORBIDDEN';
      throw forbiddenErr;
    }

    var existingAdv = existingRaw.advancedConfig && typeof existingRaw.advancedConfig === 'object'
      ? deepClone(existingRaw.advancedConfig)
      : {};
    var currentModules = Array.isArray(existingAdv.modules)
      ? getDreamNarrativePresetModules(existingRaw)
      : [];

    var now = Date.now();
    var targetModule = null;
    var nextModules = currentModules.map(function(mod) {
      if (mod.id === mid) {
        var modCreatedAt = Number(mod.createdAt) || now;
        var nextMod = Object.assign({}, deepClone(mod), {
          id: mod.id,
          createdAt: modCreatedAt,
          enabled: mod.enabled === true,
          name: validated.name,
          description: validated.description,
          content: validated.content,
          updatedAt: Math.max(now, modCreatedAt)
        });
        targetModule = nextMod;
        return nextMod;
      }
      return mod;
    });

    if (!targetModule) {
      var notFoundModErr = new Error('未找到对应的提示词模块');
      notFoundModErr.code = 'MODULE_NOT_FOUND';
      throw notFoundModErr;
    }

    var existingCreatedAt = Number(existingRaw.createdAt) || now;
    var nextUpdatedAt = Math.max(now, existingCreatedAt);
    var nextAdvancedConfig = Object.assign({}, existingAdv, {
      modulesInitialized: true,
      modules: nextModules
    });

    var updatedRecord = Object.assign({}, deepClone(existingRaw), {
      id: String(existingRaw.id || pid),
      userId: ownerUid,
      type: 'custom',
      isBuiltin: false,
      createdAt: existingCreatedAt,
      advancedConfig: nextAdvancedConfig,
      updatedAt: nextUpdatedAt
    });

    await dbPutConfig(storageKey, updatedRecord);
    return {
      preset: deepClone(updatedRecord),
      module: deepClone(targetModule),
      modules: deepClone(nextModules)
    };
  }

  async function reorderDreamNarrativePresetModules(presetId, orderedModuleIds, options) {
    var pid = String(presetId || '').trim();
    if (!pid || pid === BUILTIN_DREAM_NARRATIVE_PRESET_ID) {
      var builtinErr = new Error('内置默认预设不支持调整顺序');
      builtinErr.code = 'BUILTIN_READONLY';
      throw builtinErr;
    }
    if (!Array.isArray(orderedModuleIds) || orderedModuleIds.length === 0) {
      var invalidErr = new Error('模块排序数据无效');
      invalidErr.code = 'INVALID_MODULE_ORDER';
      throw invalidErr;
    }
    var opts = options && typeof options === 'object' ? options : {};
    var uid = getCurrentUserId(opts.userId);

    var storageKey = KEYS.DREAM_NARRATIVE_PRESET_PREFIX + pid;
    var existingRaw = await dbGetConfig(storageKey);
    if (!existingRaw || typeof existingRaw !== 'object') {
      var missingErr = new Error('未找到对应的自定义预设');
      missingErr.code = 'NOT_FOUND';
      throw missingErr;
    }
    if (existingRaw.type === 'builtin' || existingRaw.isBuiltin === true || existingRaw.id === BUILTIN_DREAM_NARRATIVE_PRESET_ID) {
      var readonlyErr = new Error('内置默认预设不支持调整顺序');
      readonlyErr.code = 'BUILTIN_READONLY';
      throw readonlyErr;
    }
    var ownerUid = sanitizeUserId(existingRaw.userId);
    if (!ownerUid || ownerUid !== uid) {
      var forbiddenErr = new Error('无权编辑其他用户的预设');
      forbiddenErr.code = 'FORBIDDEN';
      throw forbiddenErr;
    }

    var existingAdv = existingRaw.advancedConfig && typeof existingRaw.advancedConfig === 'object'
      ? deepClone(existingRaw.advancedConfig)
      : {};
    var currentModules = Array.isArray(existingAdv.modules)
      ? getDreamNarrativePresetModules(existingRaw)
      : [];
    if (currentModules.length === 0) {
      var emptyErr = new Error('当前预设暂无可排序的提示词模块');
      emptyErr.code = 'MODULE_NOT_FOUND';
      throw emptyErr;
    }

    var moduleMap = {};
    for (var i = 0; i < currentModules.length; i++) {
      moduleMap[currentModules[i].id] = deepClone(currentModules[i]);
    }

    var nextModules = [];
    var seenIds = {};
    for (var j = 0; j < orderedModuleIds.length; j++) {
      var mid = String(orderedModuleIds[j] || '').trim();
      if (!mid || !moduleMap[mid]) {
        var notFoundErr = new Error('未找到对应的提示词模块');
        notFoundErr.code = 'MODULE_NOT_FOUND';
        throw notFoundErr;
      }
      if (!seenIds[mid]) {
        seenIds[mid] = true;
        nextModules.push(moduleMap[mid]);
      }
    }
    for (var k = 0; k < currentModules.length; k++) {
      var restMod = currentModules[k];
      if (!seenIds[restMod.id]) {
        seenIds[restMod.id] = true;
        nextModules.push(deepClone(restMod));
      }
    }

    var now = Date.now();
    var existingCreatedAt = Number(existingRaw.createdAt) || now;
    var nextUpdatedAt = Math.max(now, existingCreatedAt);
    var nextAdvancedConfig = Object.assign({}, existingAdv, {
      modulesInitialized: true,
      modules: nextModules
    });

    var updatedRecord = Object.assign({}, deepClone(existingRaw), {
      id: String(existingRaw.id || pid),
      userId: ownerUid,
      type: 'custom',
      isBuiltin: false,
      createdAt: existingCreatedAt,
      advancedConfig: nextAdvancedConfig,
      updatedAt: nextUpdatedAt
    });

    await dbPutConfig(storageKey, updatedRecord);
    return {
      preset: deepClone(updatedRecord),
      modules: deepClone(nextModules)
    };
  }

  async function updateDreamNarrativePresetModuleInjectionPosition(presetId, moduleId, injectionPosition, options) {
    var pid = String(presetId || '').trim();
    if (!pid || pid === BUILTIN_DREAM_NARRATIVE_PRESET_ID) {
      var builtinErr = new Error('内置默认预设不支持修改注入位置');
      builtinErr.code = 'BUILTIN_READONLY';
      throw builtinErr;
    }
    var mid = String(moduleId || '').trim();
    if (!mid) {
      var idErr = new Error('未找到对应的提示词模块');
      idErr.code = 'MODULE_NOT_FOUND';
      throw idErr;
    }
    var pos = String(injectionPosition == null ? '' : injectionPosition).trim();
    if (DREAM_PROMPT_MODULE_INJECTION_POSITIONS.indexOf(pos) < 0) {
      var posErr = new Error('注入位置选项无效');
      posErr.code = 'INVALID_INJECTION_POSITION';
      throw posErr;
    }
    var opts = options && typeof options === 'object' ? options : {};
    var uid = getCurrentUserId(opts.userId);

    var storageKey = KEYS.DREAM_NARRATIVE_PRESET_PREFIX + pid;
    var existingRaw = await dbGetConfig(storageKey);
    if (!existingRaw || typeof existingRaw !== 'object') {
      var missingErr = new Error('未找到对应的自定义预设');
      missingErr.code = 'NOT_FOUND';
      throw missingErr;
    }
    if (existingRaw.type === 'builtin' || existingRaw.isBuiltin === true || existingRaw.id === BUILTIN_DREAM_NARRATIVE_PRESET_ID) {
      var readonlyErr = new Error('内置默认预设不支持修改注入位置');
      readonlyErr.code = 'BUILTIN_READONLY';
      throw readonlyErr;
    }
    var ownerUid = sanitizeUserId(existingRaw.userId);
    if (!ownerUid || ownerUid !== uid) {
      var forbiddenErr = new Error('无权编辑其他用户的预设');
      forbiddenErr.code = 'FORBIDDEN';
      throw forbiddenErr;
    }

    var existingAdv = existingRaw.advancedConfig && typeof existingRaw.advancedConfig === 'object'
      ? deepClone(existingRaw.advancedConfig)
      : {};
    var currentModules = Array.isArray(existingAdv.modules)
      ? getDreamNarrativePresetModules(existingRaw)
      : [];

    var now = Date.now();
    var targetModule = null;
    var nextModules = currentModules.map(function(mod) {
      if (mod.id === mid) {
        var modCreatedAt = Number(mod.createdAt) || now;
        var nextMod = Object.assign({}, deepClone(mod), {
          id: mod.id,
          createdAt: modCreatedAt,
          enabled: mod.enabled === true,
          injectionPosition: pos,
          updatedAt: Math.max(now, modCreatedAt)
        });
        targetModule = nextMod;
        return nextMod;
      }
      return mod;
    });

    if (!targetModule) {
      var notFoundModErr = new Error('未找到对应的提示词模块');
      notFoundModErr.code = 'MODULE_NOT_FOUND';
      throw notFoundModErr;
    }

    var existingCreatedAt = Number(existingRaw.createdAt) || now;
    var nextUpdatedAt = Math.max(now, existingCreatedAt);
    var nextAdvancedConfig = Object.assign({}, existingAdv, {
      modulesInitialized: true,
      modules: nextModules
    });

    var updatedRecord = Object.assign({}, deepClone(existingRaw), {
      id: String(existingRaw.id || pid),
      userId: ownerUid,
      type: 'custom',
      isBuiltin: false,
      createdAt: existingCreatedAt,
      advancedConfig: nextAdvancedConfig,
      updatedAt: nextUpdatedAt
    });

    await dbPutConfig(storageKey, updatedRecord);
    return {
      preset: deepClone(updatedRecord),
      module: deepClone(targetModule),
      modules: deepClone(nextModules)
    };
  }

  async function updateDreamNarrativePresetModulePriority(presetId, moduleId, priority, options) {
    var pid = String(presetId || '').trim();
    if (!pid || pid === BUILTIN_DREAM_NARRATIVE_PRESET_ID) {
      var builtinErr = new Error('内置默认预设不支持修改规则优先级');
      builtinErr.code = 'BUILTIN_READONLY';
      throw builtinErr;
    }
    var mid = String(moduleId || '').trim();
    if (!mid) {
      var idErr = new Error('未找到对应的提示词模块');
      idErr.code = 'MODULE_NOT_FOUND';
      throw idErr;
    }
    var prio = String(priority == null ? '' : priority).trim();
    if (DREAM_PROMPT_MODULE_PRIORITIES.indexOf(prio) < 0) {
      var prioErr = new Error('规则优先级选项无效');
      prioErr.code = 'INVALID_MODULE_PRIORITY';
      throw prioErr;
    }
    var opts = options && typeof options === 'object' ? options : {};
    var uid = getCurrentUserId(opts.userId);

    var storageKey = KEYS.DREAM_NARRATIVE_PRESET_PREFIX + pid;
    var existingRaw = await dbGetConfig(storageKey);
    if (!existingRaw || typeof existingRaw !== 'object') {
      var missingErr = new Error('未找到对应的自定义预设');
      missingErr.code = 'NOT_FOUND';
      throw missingErr;
    }
    if (existingRaw.type === 'builtin' || existingRaw.isBuiltin === true || existingRaw.id === BUILTIN_DREAM_NARRATIVE_PRESET_ID) {
      var readonlyErr = new Error('内置默认预设不支持修改规则优先级');
      readonlyErr.code = 'BUILTIN_READONLY';
      throw readonlyErr;
    }
    var ownerUid = sanitizeUserId(existingRaw.userId);
    if (!ownerUid || ownerUid !== uid) {
      var forbiddenErr = new Error('无权编辑其他用户的预设');
      forbiddenErr.code = 'FORBIDDEN';
      throw forbiddenErr;
    }

    var existingAdv = existingRaw.advancedConfig && typeof existingRaw.advancedConfig === 'object'
      ? deepClone(existingRaw.advancedConfig)
      : {};
    var currentModules = Array.isArray(existingAdv.modules)
      ? getDreamNarrativePresetModules(existingRaw)
      : [];

    var now = Date.now();
    var targetModule = null;
    var nextModules = currentModules.map(function(mod) {
      if (mod.id === mid) {
        var modCreatedAt = Number(mod.createdAt) || now;
        var nextMod = Object.assign({}, deepClone(mod), {
          id: mod.id,
          createdAt: modCreatedAt,
          enabled: mod.enabled === true,
          injectionPosition: normalizeDreamPromptModuleInjectionPosition(mod.injectionPosition),
          priority: prio,
          updatedAt: Math.max(now, modCreatedAt)
        });
        targetModule = nextMod;
        return nextMod;
      }
      return mod;
    });

    if (!targetModule) {
      var notFoundModErr = new Error('未找到对应的提示词模块');
      notFoundModErr.code = 'MODULE_NOT_FOUND';
      throw notFoundModErr;
    }

    var existingCreatedAt = Number(existingRaw.createdAt) || now;
    var nextUpdatedAt = Math.max(now, existingCreatedAt);
    var nextAdvancedConfig = Object.assign({}, existingAdv, {
      modulesInitialized: true,
      modules: nextModules
    });

    var updatedRecord = Object.assign({}, deepClone(existingRaw), {
      id: String(existingRaw.id || pid),
      userId: ownerUid,
      type: 'custom',
      isBuiltin: false,
      createdAt: existingCreatedAt,
      advancedConfig: nextAdvancedConfig,
      updatedAt: nextUpdatedAt
    });

    await dbPutConfig(storageKey, updatedRecord);
    return {
      preset: deepClone(updatedRecord),
      module: deepClone(targetModule),
      modules: deepClone(nextModules)
    };
  }

  function validateDreamPromptEntryInput(input) {
    var src = input && typeof input === 'object' ? input : {};
    var title = String(src.title == null ? '' : src.title).trim();
    if (!title) {
      var emptyTitleErr = new Error('请输入条目标题');
      emptyTitleErr.code = 'EMPTY_ENTRY_TITLE';
      throw emptyTitleErr;
    }
    if (title.length > DREAM_PROMPT_ENTRY_TITLE_MAX) {
      var longTitleErr = new Error('条目标题最多 ' + DREAM_PROMPT_ENTRY_TITLE_MAX + ' 个字符');
      longTitleErr.code = 'ENTRY_TITLE_TOO_LONG';
      throw longTitleErr;
    }
    var rawContent = String(src.content == null ? '' : src.content);
    if (!rawContent.trim()) {
      var emptyContentErr = new Error('请输入提示词内容');
      emptyContentErr.code = 'EMPTY_ENTRY_CONTENT';
      throw emptyContentErr;
    }
    if (rawContent.length > DREAM_PROMPT_ENTRY_CONTENT_MAX) {
      var longContentErr = new Error('提示词内容最多 ' + DREAM_PROMPT_ENTRY_CONTENT_MAX + ' 个字符');
      longContentErr.code = 'ENTRY_CONTENT_TOO_LONG';
      throw longContentErr;
    }
    var injectionPosition = DEFAULT_DREAM_PROMPT_MODULE_INJECTION_POSITION;
    if (src.injectionPosition !== undefined && src.injectionPosition !== null && String(src.injectionPosition).trim() !== '') {
      var posCandidate = String(src.injectionPosition).trim();
      if (!isValidDreamPromptInjectionPosition(posCandidate)) {
        var invalidPosErr = new Error('注入位置选项无效');
        invalidPosErr.code = 'INVALID_ENTRY_INJECTION_POSITION';
        throw invalidPosErr;
      }
      injectionPosition = posCandidate;
    }
    var priority = DEFAULT_DREAM_PROMPT_MODULE_PRIORITY;
    if (src.priority !== undefined && src.priority !== null && String(src.priority).trim() !== '') {
      var prioCandidate = String(src.priority).trim();
      if (!isValidDreamPromptPriority(prioCandidate)) {
        var invalidPrioErr = new Error('规则优先级选项无效');
        invalidPrioErr.code = 'INVALID_ENTRY_PRIORITY';
        throw invalidPrioErr;
      }
      priority = prioCandidate;
    }
    return {
      title: title,
      content: rawContent,
      injectionPosition: injectionPosition,
      priority: priority
    };
  }

  async function migrateDreamNarrativePresetModuleEntries(presetId, options) {
    var pid = String(presetId || '').trim();
    if (!pid || pid === BUILTIN_DREAM_NARRATIVE_PRESET_ID) return null;
    var opts = options && typeof options === 'object' ? options : {};
    var uid = getCurrentUserId(opts.userId);
    var storageKey = KEYS.DREAM_NARRATIVE_PRESET_PREFIX + pid;
    var existingRaw = await dbGetConfig(storageKey);
    if (!existingRaw || typeof existingRaw !== 'object') return null;
    if (existingRaw.type === 'builtin' || existingRaw.isBuiltin === true || existingRaw.id === BUILTIN_DREAM_NARRATIVE_PRESET_ID) {
      return null;
    }
    var ownerUid = sanitizeUserId(existingRaw.userId);
    if (!ownerUid || ownerUid !== uid) return null;

    var existingAdv = existingRaw.advancedConfig && typeof existingRaw.advancedConfig === 'object'
      ? existingRaw.advancedConfig
      : null;
    if (!existingAdv || !Array.isArray(existingAdv.modules) || existingAdv.modules.length === 0) {
      return {
        preset: deepClone(existingRaw),
        modules: getDreamNarrativePresetModules(existingRaw),
        migrated: false
      };
    }

    var needsMigration = false;
    for (var i = 0; i < existingAdv.modules.length; i++) {
      var rawMod = existingAdv.modules[i];
      if (!rawMod || typeof rawMod !== 'object') continue;
      if (
        !Array.isArray(rawMod.entries) ||
        rawMod.legacyContentMigrated !== true ||
        rawMod.entryConfigMigrated !== true
      ) {
        needsMigration = true;
        break;
      }
      for (var ei = 0; ei < rawMod.entries.length; ei++) {
        var rawEntry = rawMod.entries[ei];
        if (
          !rawEntry ||
          typeof rawEntry !== 'object' ||
          !isValidDreamPromptInjectionPosition(rawEntry.injectionPosition) ||
          !isValidDreamPromptPriority(rawEntry.priority)
        ) {
          needsMigration = true;
          break;
        }
      }
      if (needsMigration) break;
    }

    var normalizedModules = getDreamNarrativePresetModules(existingRaw);
    if (!needsMigration) {
      return {
        preset: deepClone(existingRaw),
        modules: deepClone(normalizedModules),
        migrated: false
      };
    }

    var nextAdvancedConfig = Object.assign({}, deepClone(existingAdv), {
      modulesInitialized: true,
      modules: normalizedModules
    });
    var updatedRecord = Object.assign({}, deepClone(existingRaw), {
      id: String(existingRaw.id || pid),
      userId: ownerUid,
      type: 'custom',
      isBuiltin: false,
      advancedConfig: nextAdvancedConfig
    });
    await dbPutConfig(storageKey, updatedRecord);
    return {
      preset: deepClone(updatedRecord),
      modules: deepClone(normalizedModules),
      migrated: true
    };
  }

  async function createDreamNarrativePresetModuleEntry(presetId, moduleId, input, options) {
    var pid = String(presetId || '').trim();
    if (!pid || pid === BUILTIN_DREAM_NARRATIVE_PRESET_ID) {
      var builtinErr = new Error('内置默认预设不支持添加提示词');
      builtinErr.code = 'BUILTIN_READONLY';
      throw builtinErr;
    }
    var mid = String(moduleId || '').trim();
    if (!mid) {
      var idErr = new Error('未找到对应的提示词模块');
      idErr.code = 'MODULE_NOT_FOUND';
      throw idErr;
    }
    var validated = validateDreamPromptEntryInput(input);
    var opts = options && typeof options === 'object' ? options : {};
    var uid = getCurrentUserId(opts.userId);

    var storageKey = KEYS.DREAM_NARRATIVE_PRESET_PREFIX + pid;
    var existingRaw = await dbGetConfig(storageKey);
    if (!existingRaw || typeof existingRaw !== 'object') {
      var missingErr = new Error('未找到对应的自定义预设');
      missingErr.code = 'NOT_FOUND';
      throw missingErr;
    }
    if (existingRaw.type === 'builtin' || existingRaw.isBuiltin === true || existingRaw.id === BUILTIN_DREAM_NARRATIVE_PRESET_ID) {
      var readonlyErr = new Error('内置默认预设不支持添加提示词');
      readonlyErr.code = 'BUILTIN_READONLY';
      throw readonlyErr;
    }
    var ownerUid = sanitizeUserId(existingRaw.userId);
    if (!ownerUid || ownerUid !== uid) {
      var forbiddenErr = new Error('无权编辑其他用户的预设');
      forbiddenErr.code = 'FORBIDDEN';
      throw forbiddenErr;
    }

    var existingAdv = existingRaw.advancedConfig && typeof existingRaw.advancedConfig === 'object'
      ? deepClone(existingRaw.advancedConfig)
      : {};
    var currentModules = Array.isArray(existingAdv.modules)
      ? getDreamNarrativePresetModules(existingRaw)
      : [];

    var now = Date.now();
    var targetModule = null;
    var createdEntry = null;
    var nextEntriesList = null;

    var nextModules = currentModules.map(function(mod) {
      if (mod.id === mid) {
        var modCreatedAt = Number(mod.createdAt) || now;
        var existingEntries = Array.isArray(mod.entries) ? deepClone(mod.entries) : [];
        var entryIdSet = {};
        for (var ei = 0; ei < existingEntries.length; ei++) {
          entryIdSet[existingEntries[ei].id] = true;
        }
        var newEntryId = generateDreamPromptEntryId();
        while (entryIdSet[newEntryId]) {
          newEntryId = generateDreamPromptEntryId();
        }
        createdEntry = {
          id: newEntryId,
          title: validated.title,
          content: validated.content,
          enabled: true,
          injectionPosition: validated.injectionPosition,
          priority: validated.priority,
          createdAt: now,
          updatedAt: now
        };
        nextEntriesList = existingEntries.concat([createdEntry]);
        var nextMod = Object.assign({}, deepClone(mod), {
          id: mod.id,
          createdAt: modCreatedAt,
          enabled: mod.enabled === true,
          entries: nextEntriesList,
          legacyContentMigrated: true,
          entryConfigMigrated: true,
          updatedAt: Math.max(now, modCreatedAt)
        });
        targetModule = nextMod;
        return nextMod;
      }
      return mod;
    });

    if (!targetModule || !createdEntry) {
      var notFoundModErr = new Error('未找到对应的提示词模块');
      notFoundModErr.code = 'MODULE_NOT_FOUND';
      throw notFoundModErr;
    }

    var existingCreatedAt = Number(existingRaw.createdAt) || now;
    var nextUpdatedAt = Math.max(now, existingCreatedAt);
    var nextAdvancedConfig = Object.assign({}, existingAdv, {
      modulesInitialized: true,
      modules: nextModules
    });

    var updatedRecord = Object.assign({}, deepClone(existingRaw), {
      id: String(existingRaw.id || pid),
      userId: ownerUid,
      type: 'custom',
      isBuiltin: false,
      createdAt: existingCreatedAt,
      advancedConfig: nextAdvancedConfig,
      updatedAt: nextUpdatedAt
    });

    await dbPutConfig(storageKey, updatedRecord);
    return {
      preset: deepClone(updatedRecord),
      module: deepClone(targetModule),
      entry: deepClone(createdEntry),
      entries: deepClone(nextEntriesList),
      modules: deepClone(nextModules)
    };
  }

  async function updateDreamNarrativePresetModuleEntryInjectionPosition(presetId, moduleId, entryId, injectionPosition, options) {
    var pid = String(presetId || '').trim();
    if (!pid || pid === BUILTIN_DREAM_NARRATIVE_PRESET_ID) {
      var builtinErr = new Error('内置默认预设不支持修改注入位置');
      builtinErr.code = 'BUILTIN_READONLY';
      throw builtinErr;
    }
    var mid = String(moduleId || '').trim();
    if (!mid) {
      var modIdErr = new Error('未找到对应的提示词模块');
      modIdErr.code = 'MODULE_NOT_FOUND';
      throw modIdErr;
    }
    var eid = String(entryId || '').trim();
    if (!eid) {
      var entryIdErr = new Error('未找到对应的提示词条目');
      entryIdErr.code = 'ENTRY_NOT_FOUND';
      throw entryIdErr;
    }
    var pos = String(injectionPosition == null ? '' : injectionPosition).trim();
    if (!isValidDreamPromptInjectionPosition(pos)) {
      var posErr = new Error('注入位置选项无效');
      posErr.code = 'INVALID_ENTRY_INJECTION_POSITION';
      throw posErr;
    }
    var opts = options && typeof options === 'object' ? options : {};
    var uid = getCurrentUserId(opts.userId);

    var storageKey = KEYS.DREAM_NARRATIVE_PRESET_PREFIX + pid;
    var existingRaw = await dbGetConfig(storageKey);
    if (!existingRaw || typeof existingRaw !== 'object') {
      var missingErr = new Error('未找到对应的自定义预设');
      missingErr.code = 'NOT_FOUND';
      throw missingErr;
    }
    if (existingRaw.type === 'builtin' || existingRaw.isBuiltin === true || existingRaw.id === BUILTIN_DREAM_NARRATIVE_PRESET_ID) {
      var readonlyErr = new Error('内置默认预设不支持修改注入位置');
      readonlyErr.code = 'BUILTIN_READONLY';
      throw readonlyErr;
    }
    var ownerUid = sanitizeUserId(existingRaw.userId);
    if (!ownerUid || ownerUid !== uid) {
      var forbiddenErr = new Error('无权编辑其他用户的预设');
      forbiddenErr.code = 'FORBIDDEN';
      throw forbiddenErr;
    }

    var existingAdv = existingRaw.advancedConfig && typeof existingRaw.advancedConfig === 'object'
      ? deepClone(existingRaw.advancedConfig)
      : {};
    var currentModules = Array.isArray(existingAdv.modules)
      ? getDreamNarrativePresetModules(existingRaw)
      : [];

    var now = Date.now();
    var targetModule = null;
    var targetEntry = null;
    var nextEntriesList = null;

    var nextModules = currentModules.map(function(mod) {
      if (mod.id === mid) {
        var modCreatedAt = Number(mod.createdAt) || now;
        var existingEntries = Array.isArray(mod.entries) ? deepClone(mod.entries) : [];
        nextEntriesList = existingEntries.map(function(entry) {
          if (entry.id === eid) {
            var entryCreatedAt = Number(entry.createdAt) || now;
            var nextEntry = Object.assign({}, deepClone(entry), {
              id: entry.id,
              title: entry.title,
              content: entry.content,
              enabled: isDreamPromptEntryEnabled(entry),
              injectionPosition: pos,
              priority: getDreamPromptEntryPriority(entry),
              createdAt: entryCreatedAt,
              updatedAt: Math.max(now, entryCreatedAt)
            });
            targetEntry = nextEntry;
            return nextEntry;
          }
          return entry;
        });
        var nextMod = Object.assign({}, deepClone(mod), {
          id: mod.id,
          createdAt: modCreatedAt,
          enabled: mod.enabled === true,
          entries: nextEntriesList,
          legacyContentMigrated: true,
          entryConfigMigrated: true,
          updatedAt: Math.max(now, modCreatedAt)
        });
        targetModule = nextMod;
        return nextMod;
      }
      return mod;
    });

    if (!targetModule) {
      var notFoundModErr = new Error('未找到对应的提示词模块');
      notFoundModErr.code = 'MODULE_NOT_FOUND';
      throw notFoundModErr;
    }
    if (!targetEntry) {
      var notFoundEntryErr = new Error('未找到对应的提示词条目');
      notFoundEntryErr.code = 'ENTRY_NOT_FOUND';
      throw notFoundEntryErr;
    }

    var existingCreatedAt = Number(existingRaw.createdAt) || now;
    var nextUpdatedAt = Math.max(now, existingCreatedAt);
    var nextAdvancedConfig = Object.assign({}, existingAdv, {
      modulesInitialized: true,
      modules: nextModules
    });

    var updatedRecord = Object.assign({}, deepClone(existingRaw), {
      id: String(existingRaw.id || pid),
      userId: ownerUid,
      type: 'custom',
      isBuiltin: false,
      createdAt: existingCreatedAt,
      advancedConfig: nextAdvancedConfig,
      updatedAt: nextUpdatedAt
    });

    await dbPutConfig(storageKey, updatedRecord);
    return {
      preset: deepClone(updatedRecord),
      module: deepClone(targetModule),
      entry: deepClone(targetEntry),
      entries: deepClone(nextEntriesList),
      modules: deepClone(nextModules)
    };
  }

  async function updateDreamNarrativePresetModuleEntryPriority(presetId, moduleId, entryId, priority, options) {
    var pid = String(presetId || '').trim();
    if (!pid || pid === BUILTIN_DREAM_NARRATIVE_PRESET_ID) {
      var builtinErr = new Error('内置默认预设不支持修改规则优先级');
      builtinErr.code = 'BUILTIN_READONLY';
      throw builtinErr;
    }
    var mid = String(moduleId || '').trim();
    if (!mid) {
      var modIdErr = new Error('未找到对应的提示词模块');
      modIdErr.code = 'MODULE_NOT_FOUND';
      throw modIdErr;
    }
    var eid = String(entryId || '').trim();
    if (!eid) {
      var entryIdErr = new Error('未找到对应的提示词条目');
      entryIdErr.code = 'ENTRY_NOT_FOUND';
      throw entryIdErr;
    }
    var prio = String(priority == null ? '' : priority).trim();
    if (!isValidDreamPromptPriority(prio)) {
      var prioErr = new Error('规则优先级选项无效');
      prioErr.code = 'INVALID_ENTRY_PRIORITY';
      throw prioErr;
    }
    var opts = options && typeof options === 'object' ? options : {};
    var uid = getCurrentUserId(opts.userId);

    var storageKey = KEYS.DREAM_NARRATIVE_PRESET_PREFIX + pid;
    var existingRaw = await dbGetConfig(storageKey);
    if (!existingRaw || typeof existingRaw !== 'object') {
      var missingErr = new Error('未找到对应的自定义预设');
      missingErr.code = 'NOT_FOUND';
      throw missingErr;
    }
    if (existingRaw.type === 'builtin' || existingRaw.isBuiltin === true || existingRaw.id === BUILTIN_DREAM_NARRATIVE_PRESET_ID) {
      var readonlyErr = new Error('内置默认预设不支持修改规则优先级');
      readonlyErr.code = 'BUILTIN_READONLY';
      throw readonlyErr;
    }
    var ownerUid = sanitizeUserId(existingRaw.userId);
    if (!ownerUid || ownerUid !== uid) {
      var forbiddenErr = new Error('无权编辑其他用户的预设');
      forbiddenErr.code = 'FORBIDDEN';
      throw forbiddenErr;
    }

    var existingAdv = existingRaw.advancedConfig && typeof existingRaw.advancedConfig === 'object'
      ? deepClone(existingRaw.advancedConfig)
      : {};
    var currentModules = Array.isArray(existingAdv.modules)
      ? getDreamNarrativePresetModules(existingRaw)
      : [];

    var now = Date.now();
    var targetModule = null;
    var targetEntry = null;
    var nextEntriesList = null;

    var nextModules = currentModules.map(function(mod) {
      if (mod.id === mid) {
        var modCreatedAt = Number(mod.createdAt) || now;
        var existingEntries = Array.isArray(mod.entries) ? deepClone(mod.entries) : [];
        nextEntriesList = existingEntries.map(function(entry) {
          if (entry.id === eid) {
            var entryCreatedAt = Number(entry.createdAt) || now;
            var nextEntry = Object.assign({}, deepClone(entry), {
              id: entry.id,
              title: entry.title,
              content: entry.content,
              enabled: isDreamPromptEntryEnabled(entry),
              injectionPosition: getDreamPromptEntryInjectionPosition(entry),
              priority: prio,
              createdAt: entryCreatedAt,
              updatedAt: Math.max(now, entryCreatedAt)
            });
            targetEntry = nextEntry;
            return nextEntry;
          }
          return entry;
        });
        var nextMod = Object.assign({}, deepClone(mod), {
          id: mod.id,
          createdAt: modCreatedAt,
          enabled: mod.enabled === true,
          entries: nextEntriesList,
          legacyContentMigrated: true,
          entryConfigMigrated: true,
          updatedAt: Math.max(now, modCreatedAt)
        });
        targetModule = nextMod;
        return nextMod;
      }
      return mod;
    });

    if (!targetModule) {
      var notFoundModErr = new Error('未找到对应的提示词模块');
      notFoundModErr.code = 'MODULE_NOT_FOUND';
      throw notFoundModErr;
    }
    if (!targetEntry) {
      var notFoundEntryErr = new Error('未找到对应的提示词条目');
      notFoundEntryErr.code = 'ENTRY_NOT_FOUND';
      throw notFoundEntryErr;
    }

    var existingCreatedAt = Number(existingRaw.createdAt) || now;
    var nextUpdatedAt = Math.max(now, existingCreatedAt);
    var nextAdvancedConfig = Object.assign({}, existingAdv, {
      modulesInitialized: true,
      modules: nextModules
    });

    var updatedRecord = Object.assign({}, deepClone(existingRaw), {
      id: String(existingRaw.id || pid),
      userId: ownerUid,
      type: 'custom',
      isBuiltin: false,
      createdAt: existingCreatedAt,
      advancedConfig: nextAdvancedConfig,
      updatedAt: nextUpdatedAt
    });

    await dbPutConfig(storageKey, updatedRecord);
    return {
      preset: deepClone(updatedRecord),
      module: deepClone(targetModule),
      entry: deepClone(targetEntry),
      entries: deepClone(nextEntriesList),
      modules: deepClone(nextModules)
    };
  }

  async function updateDreamNarrativePresetModuleEntry(presetId, moduleId, entryId, patch, options) {
    var pid = String(presetId || '').trim();
    if (!pid || pid === BUILTIN_DREAM_NARRATIVE_PRESET_ID) {
      var builtinErr = new Error('内置默认预设不支持编辑提示词条目');
      builtinErr.code = 'BUILTIN_READONLY';
      throw builtinErr;
    }
    var mid = String(moduleId || '').trim();
    if (!mid) {
      var modIdErr = new Error('未找到对应的提示词模块');
      modIdErr.code = 'MODULE_NOT_FOUND';
      throw modIdErr;
    }
    var eid = String(entryId || '').trim();
    if (!eid) {
      var entryIdErr = new Error('未找到对应的提示词条目');
      entryIdErr.code = 'ENTRY_NOT_FOUND';
      throw entryIdErr;
    }
    var srcPatch = patch && typeof patch === 'object' ? patch : {};
    var validated = validateDreamPromptEntryInput({
      title: srcPatch.title,
      content: srcPatch.content
    });
    var opts = options && typeof options === 'object' ? options : {};
    var uid = getCurrentUserId(opts.userId);

    var storageKey = KEYS.DREAM_NARRATIVE_PRESET_PREFIX + pid;
    var existingRaw = await dbGetConfig(storageKey);
    if (!existingRaw || typeof existingRaw !== 'object') {
      var missingErr = new Error('未找到对应的自定义预设');
      missingErr.code = 'NOT_FOUND';
      throw missingErr;
    }
    if (existingRaw.type === 'builtin' || existingRaw.isBuiltin === true || existingRaw.id === BUILTIN_DREAM_NARRATIVE_PRESET_ID) {
      var readonlyErr = new Error('内置默认预设不支持编辑提示词条目');
      readonlyErr.code = 'BUILTIN_READONLY';
      throw readonlyErr;
    }
    var ownerUid = sanitizeUserId(existingRaw.userId);
    if (!ownerUid || ownerUid !== uid) {
      var forbiddenErr = new Error('无权编辑其他用户的预设');
      forbiddenErr.code = 'FORBIDDEN';
      throw forbiddenErr;
    }

    var existingAdv = existingRaw.advancedConfig && typeof existingRaw.advancedConfig === 'object'
      ? deepClone(existingRaw.advancedConfig)
      : {};
    var currentModules = Array.isArray(existingAdv.modules)
      ? getDreamNarrativePresetModules(existingRaw)
      : [];

    var now = Date.now();
    var targetModule = null;
    var targetEntry = null;
    var nextEntriesList = null;

    var nextModules = currentModules.map(function(mod) {
      if (mod.id === mid) {
        var modCreatedAt = Number(mod.createdAt) || now;
        var existingEntries = Array.isArray(mod.entries) ? deepClone(mod.entries) : [];
        nextEntriesList = existingEntries.map(function(entry) {
          if (entry.id === eid) {
            var entryCreatedAt = Number(entry.createdAt) || now;
            var nextEntry = Object.assign({}, deepClone(entry), {
              id: entry.id,
              title: validated.title,
              content: validated.content,
              enabled: isDreamPromptEntryEnabled(entry),
              injectionPosition: getDreamPromptEntryInjectionPosition(entry),
              priority: getDreamPromptEntryPriority(entry),
              createdAt: entryCreatedAt,
              updatedAt: Math.max(now, entryCreatedAt)
            });
            targetEntry = nextEntry;
            return nextEntry;
          }
          return entry;
        });
        var nextMod = Object.assign({}, deepClone(mod), {
          id: mod.id,
          createdAt: modCreatedAt,
          enabled: mod.enabled === true,
          entries: nextEntriesList,
          legacyContentMigrated: true,
          entryConfigMigrated: true,
          updatedAt: Math.max(now, modCreatedAt)
        });
        targetModule = nextMod;
        return nextMod;
      }
      return mod;
    });

    if (!targetModule) {
      var notFoundModErr = new Error('未找到对应的提示词模块');
      notFoundModErr.code = 'MODULE_NOT_FOUND';
      throw notFoundModErr;
    }
    if (!targetEntry) {
      var notFoundEntryErr = new Error('未找到对应的提示词条目');
      notFoundEntryErr.code = 'ENTRY_NOT_FOUND';
      throw notFoundEntryErr;
    }

    var existingCreatedAt = Number(existingRaw.createdAt) || now;
    var nextUpdatedAt = Math.max(now, existingCreatedAt);
    var nextAdvancedConfig = Object.assign({}, existingAdv, {
      modulesInitialized: true,
      modules: nextModules
    });

    var updatedRecord = Object.assign({}, deepClone(existingRaw), {
      id: String(existingRaw.id || pid),
      userId: ownerUid,
      type: 'custom',
      isBuiltin: false,
      createdAt: existingCreatedAt,
      advancedConfig: nextAdvancedConfig,
      updatedAt: nextUpdatedAt
    });

    await dbPutConfig(storageKey, updatedRecord);
    return {
      preset: deepClone(updatedRecord),
      module: deepClone(targetModule),
      entry: deepClone(targetEntry),
      entries: deepClone(nextEntriesList),
      modules: deepClone(nextModules)
    };
  }

  async function setDreamNarrativePresetModuleEntryEnabled(presetId, moduleId, entryId, enabled, options) {
    var pid = String(presetId || '').trim();
    if (!pid || pid === BUILTIN_DREAM_NARRATIVE_PRESET_ID) {
      var builtinErr = new Error('内置默认预设不支持修改条目开关');
      builtinErr.code = 'BUILTIN_READONLY';
      throw builtinErr;
    }
    var mid = String(moduleId || '').trim();
    if (!mid) {
      var modIdErr = new Error('未找到对应的提示词模块');
      modIdErr.code = 'MODULE_NOT_FOUND';
      throw modIdErr;
    }
    var eid = String(entryId || '').trim();
    if (!eid) {
      var entryIdErr = new Error('未找到对应的提示词条目');
      entryIdErr.code = 'ENTRY_NOT_FOUND';
      throw entryIdErr;
    }
    var opts = options && typeof options === 'object' ? options : {};
    var uid = getCurrentUserId(opts.userId);

    var storageKey = KEYS.DREAM_NARRATIVE_PRESET_PREFIX + pid;
    var existingRaw = await dbGetConfig(storageKey);
    if (!existingRaw || typeof existingRaw !== 'object') {
      var missingErr = new Error('未找到对应的自定义预设');
      missingErr.code = 'NOT_FOUND';
      throw missingErr;
    }
    if (existingRaw.type === 'builtin' || existingRaw.isBuiltin === true || existingRaw.id === BUILTIN_DREAM_NARRATIVE_PRESET_ID) {
      var readonlyErr = new Error('内置默认预设不支持修改条目开关');
      readonlyErr.code = 'BUILTIN_READONLY';
      throw readonlyErr;
    }
    var ownerUid = sanitizeUserId(existingRaw.userId);
    if (!ownerUid || ownerUid !== uid) {
      var forbiddenErr = new Error('无权编辑其他用户的预设');
      forbiddenErr.code = 'FORBIDDEN';
      throw forbiddenErr;
    }

    var existingAdv = existingRaw.advancedConfig && typeof existingRaw.advancedConfig === 'object'
      ? deepClone(existingRaw.advancedConfig)
      : {};
    var currentModules = Array.isArray(existingAdv.modules)
      ? getDreamNarrativePresetModules(existingRaw)
      : [];

    var now = Date.now();
    var targetModule = null;
    var targetEntry = null;
    var nextEntriesList = null;

    var nextModules = currentModules.map(function(mod) {
      if (mod.id === mid) {
        var modCreatedAt = Number(mod.createdAt) || now;
        var existingEntries = Array.isArray(mod.entries) ? deepClone(mod.entries) : [];
        nextEntriesList = existingEntries.map(function(entry) {
          if (entry.id === eid) {
            var entryCreatedAt = Number(entry.createdAt) || now;
            var nextEntry = Object.assign({}, deepClone(entry), {
              id: entry.id,
              title: entry.title,
              content: entry.content,
              enabled: !!enabled,
              injectionPosition: getDreamPromptEntryInjectionPosition(entry),
              priority: getDreamPromptEntryPriority(entry),
              createdAt: entryCreatedAt,
              updatedAt: Math.max(now, entryCreatedAt)
            });
            targetEntry = nextEntry;
            return nextEntry;
          }
          return entry;
        });
        var nextMod = Object.assign({}, deepClone(mod), {
          id: mod.id,
          createdAt: modCreatedAt,
          enabled: mod.enabled === true,
          entries: nextEntriesList,
          legacyContentMigrated: true,
          entryConfigMigrated: true,
          updatedAt: Math.max(now, modCreatedAt)
        });
        targetModule = nextMod;
        return nextMod;
      }
      return mod;
    });

    if (!targetModule) {
      var notFoundModErr = new Error('未找到对应的提示词模块');
      notFoundModErr.code = 'MODULE_NOT_FOUND';
      throw notFoundModErr;
    }
    if (!targetEntry) {
      var notFoundEntryErr = new Error('未找到对应的提示词条目');
      notFoundEntryErr.code = 'ENTRY_NOT_FOUND';
      throw notFoundEntryErr;
    }

    var existingCreatedAt = Number(existingRaw.createdAt) || now;
    var nextUpdatedAt = Math.max(now, existingCreatedAt);
    var nextAdvancedConfig = Object.assign({}, existingAdv, {
      modulesInitialized: true,
      modules: nextModules
    });

    var updatedRecord = Object.assign({}, deepClone(existingRaw), {
      id: String(existingRaw.id || pid),
      userId: ownerUid,
      type: 'custom',
      isBuiltin: false,
      createdAt: existingCreatedAt,
      advancedConfig: nextAdvancedConfig,
      updatedAt: nextUpdatedAt
    });

    await dbPutConfig(storageKey, updatedRecord);
    return {
      preset: deepClone(updatedRecord),
      module: deepClone(targetModule),
      entry: deepClone(targetEntry),
      entries: deepClone(nextEntriesList),
      modules: deepClone(nextModules)
    };
  }

  async function reorderDreamNarrativePresetModuleEntries(presetId, moduleId, orderedEntryIds, options) {
    var pid = String(presetId || '').trim();
    if (!pid || pid === BUILTIN_DREAM_NARRATIVE_PRESET_ID) {
      var builtinErr = new Error('内置默认预设不支持调整顺序');
      builtinErr.code = 'BUILTIN_READONLY';
      throw builtinErr;
    }
    var mid = String(moduleId || '').trim();
    if (!mid) {
      var modIdErr = new Error('未找到对应的提示词模块');
      modIdErr.code = 'MODULE_NOT_FOUND';
      throw modIdErr;
    }
    if (!Array.isArray(orderedEntryIds) || orderedEntryIds.length === 0) {
      var invalidErr = new Error('提示词条目排序数据无效');
      invalidErr.code = 'INVALID_ENTRY_ORDER';
      throw invalidErr;
    }
    var opts = options && typeof options === 'object' ? options : {};
    var uid = getCurrentUserId(opts.userId);

    var storageKey = KEYS.DREAM_NARRATIVE_PRESET_PREFIX + pid;
    var existingRaw = await dbGetConfig(storageKey);
    if (!existingRaw || typeof existingRaw !== 'object') {
      var missingErr = new Error('未找到对应的自定义预设');
      missingErr.code = 'NOT_FOUND';
      throw missingErr;
    }
    if (existingRaw.type === 'builtin' || existingRaw.isBuiltin === true || existingRaw.id === BUILTIN_DREAM_NARRATIVE_PRESET_ID) {
      var readonlyErr = new Error('内置默认预设不支持调整顺序');
      readonlyErr.code = 'BUILTIN_READONLY';
      throw readonlyErr;
    }
    var ownerUid = sanitizeUserId(existingRaw.userId);
    if (!ownerUid || ownerUid !== uid) {
      var forbiddenErr = new Error('无权编辑其他用户的预设');
      forbiddenErr.code = 'FORBIDDEN';
      throw forbiddenErr;
    }

    var existingAdv = existingRaw.advancedConfig && typeof existingRaw.advancedConfig === 'object'
      ? deepClone(existingRaw.advancedConfig)
      : {};
    var currentModules = Array.isArray(existingAdv.modules)
      ? getDreamNarrativePresetModules(existingRaw)
      : [];

    var now = Date.now();
    var targetModule = null;
    var nextEntriesList = null;
    var entryNotFoundErr = null;
    var emptyEntriesErr = null;

    var nextModules = currentModules.map(function(mod) {
      if (mod.id === mid) {
        var modCreatedAt = Number(mod.createdAt) || now;
        var existingEntries = Array.isArray(mod.entries) ? deepClone(mod.entries) : [];
        if (existingEntries.length === 0) {
          emptyEntriesErr = new Error('当前模块暂无可排序的提示词条目');
          emptyEntriesErr.code = 'ENTRY_NOT_FOUND';
          return mod;
        }
        var entryMap = {};
        for (var i = 0; i < existingEntries.length; i++) {
          entryMap[existingEntries[i].id] = deepClone(existingEntries[i]);
        }

        var reordered = [];
        var seenIds = {};
        for (var j = 0; j < orderedEntryIds.length; j++) {
          var eid = String(orderedEntryIds[j] || '').trim();
          if (!eid || !entryMap[eid]) {
            entryNotFoundErr = new Error('未找到对应的提示词条目');
            entryNotFoundErr.code = 'ENTRY_NOT_FOUND';
            return mod;
          }
          if (!seenIds[eid]) {
            seenIds[eid] = true;
            reordered.push(entryMap[eid]);
          }
        }
        for (var k = 0; k < existingEntries.length; k++) {
          var restEntry = existingEntries[k];
          if (!seenIds[restEntry.id]) {
            seenIds[restEntry.id] = true;
            reordered.push(deepClone(restEntry));
          }
        }

        nextEntriesList = reordered;
        var nextMod = Object.assign({}, deepClone(mod), {
          id: mod.id,
          createdAt: modCreatedAt,
          enabled: mod.enabled === true,
          entries: nextEntriesList,
          legacyContentMigrated: true,
          entryConfigMigrated: true,
          updatedAt: Math.max(now, modCreatedAt)
        });
        targetModule = nextMod;
        return nextMod;
      }
      return mod;
    });

    if (emptyEntriesErr) {
      throw emptyEntriesErr;
    }
    if (entryNotFoundErr) {
      throw entryNotFoundErr;
    }
    if (!targetModule || !Array.isArray(nextEntriesList)) {
      var notFoundModErr = new Error('未找到对应的提示词模块');
      notFoundModErr.code = 'MODULE_NOT_FOUND';
      throw notFoundModErr;
    }

    var existingCreatedAt = Number(existingRaw.createdAt) || now;
    var nextUpdatedAt = Math.max(now, existingCreatedAt);
    var nextAdvancedConfig = Object.assign({}, existingAdv, {
      modulesInitialized: true,
      modules: nextModules
    });

    var updatedRecord = Object.assign({}, deepClone(existingRaw), {
      id: String(existingRaw.id || pid),
      userId: ownerUid,
      type: 'custom',
      isBuiltin: false,
      createdAt: existingCreatedAt,
      advancedConfig: nextAdvancedConfig,
      updatedAt: nextUpdatedAt
    });

    await dbPutConfig(storageKey, updatedRecord);
    return {
      preset: deepClone(updatedRecord),
      module: deepClone(targetModule),
      entries: deepClone(nextEntriesList),
      modules: deepClone(nextModules)
    };
  }

  function buildDuplicateDreamPromptEntryTitle(originalTitle, existingTitles) {
    var rawTitle = String(originalTitle || '').trim() || '未命名提示词';
    var baseTitle = rawTitle.replace(/（副本(?:\s+\d+)?）$/, '').trim() || rawTitle;
    var usedSet = {};
    if (Array.isArray(existingTitles)) {
      for (var i = 0; i < existingTitles.length; i++) {
        var t = String(existingTitles[i] || '').trim();
        if (t) usedSet[t] = true;
      }
    }
    var maxLen = DREAM_PROMPT_ENTRY_TITLE_MAX;
    function composeWithSuffix(suffix) {
      var allowBaseLen = Math.max(1, maxLen - suffix.length);
      var trimmedBase = baseTitle.slice(0, allowBaseLen).trim() || baseTitle.slice(0, allowBaseLen);
      return (trimmedBase + suffix).slice(0, maxLen);
    }
    var firstCandidate = composeWithSuffix('（副本）');
    if (!usedSet[firstCandidate]) {
      return firstCandidate;
    }
    for (var seq = 2; seq < 10000; seq++) {
      var nextCandidate = composeWithSuffix('（副本 ' + seq + '）');
      if (!usedSet[nextCandidate]) {
        return nextCandidate;
      }
    }
    return composeWithSuffix('（副本 ' + Date.now().toString().slice(-4) + '）');
  }

  async function duplicateDreamNarrativePresetModuleEntry(presetId, moduleId, entryId, options) {
    var pid = String(presetId || '').trim();
    if (!pid || pid === BUILTIN_DREAM_NARRATIVE_PRESET_ID) {
      var builtinErr = new Error('内置默认预设不支持复制提示词条目');
      builtinErr.code = 'BUILTIN_READONLY';
      throw builtinErr;
    }
    var mid = String(moduleId || '').trim();
    if (!mid) {
      var modIdErr = new Error('未找到对应的提示词模块');
      modIdErr.code = 'MODULE_NOT_FOUND';
      throw modIdErr;
    }
    var eid = String(entryId || '').trim();
    if (!eid) {
      var entryIdErr = new Error('未找到对应的提示词条目');
      entryIdErr.code = 'ENTRY_NOT_FOUND';
      throw entryIdErr;
    }
    var opts = options && typeof options === 'object' ? options : {};
    var uid = getCurrentUserId(opts.userId);

    var storageKey = KEYS.DREAM_NARRATIVE_PRESET_PREFIX + pid;
    var existingRaw = await dbGetConfig(storageKey);
    if (!existingRaw || typeof existingRaw !== 'object') {
      var missingErr = new Error('未找到对应的自定义预设');
      missingErr.code = 'NOT_FOUND';
      throw missingErr;
    }
    if (existingRaw.type === 'builtin' || existingRaw.isBuiltin === true || existingRaw.id === BUILTIN_DREAM_NARRATIVE_PRESET_ID) {
      var readonlyErr = new Error('内置默认预设不支持复制提示词条目');
      readonlyErr.code = 'BUILTIN_READONLY';
      throw readonlyErr;
    }
    var ownerUid = sanitizeUserId(existingRaw.userId);
    if (!ownerUid || ownerUid !== uid) {
      var forbiddenErr = new Error('无权编辑其他用户的预设');
      forbiddenErr.code = 'FORBIDDEN';
      throw forbiddenErr;
    }

    var existingAdv = existingRaw.advancedConfig && typeof existingRaw.advancedConfig === 'object'
      ? deepClone(existingRaw.advancedConfig)
      : {};
    var currentModules = Array.isArray(existingAdv.modules)
      ? getDreamNarrativePresetModules(existingRaw)
      : [];

    var now = Date.now();
    var targetModule = null;
    var sourceEntryCopy = null;
    var duplicatedEntry = null;
    var nextEntriesList = null;
    var insertIndex = -1;

    var nextModules = currentModules.map(function(mod) {
      if (mod.id === mid) {
        var modCreatedAt = Number(mod.createdAt) || now;
        var existingEntries = Array.isArray(mod.entries) ? deepClone(mod.entries) : [];
        var sourceIdx = -1;
        var entryIdSet = {};
        var existingTitles = [];
        for (var i = 0; i < existingEntries.length; i++) {
          var item = existingEntries[i];
          if (item && item.id) {
            entryIdSet[item.id] = true;
            if (item.id === eid) {
              sourceIdx = i;
            }
          }
          if (item && typeof item.title === 'string') {
            existingTitles.push(item.title);
          }
        }
        if (sourceIdx < 0) {
          targetModule = mod;
          return mod;
        }
        var sourceEntry = existingEntries[sourceIdx];
        sourceEntryCopy = deepClone(sourceEntry);
        var newEntryId = generateDreamPromptEntryId();
        while (entryIdSet[newEntryId] || newEntryId === sourceEntry.id) {
          newEntryId = generateDreamPromptEntryId();
        }
        var duplicateTitle = buildDuplicateDreamPromptEntryTitle(sourceEntry.title, existingTitles);
        duplicatedEntry = {
          id: newEntryId,
          title: duplicateTitle,
          content: typeof sourceEntry.content === 'string' ? sourceEntry.content : '',
          enabled: isDreamPromptEntryEnabled(sourceEntry),
          injectionPosition: getDreamPromptEntryInjectionPosition(sourceEntry),
          priority: getDreamPromptEntryPriority(sourceEntry),
          createdAt: now,
          updatedAt: now
        };
        insertIndex = sourceIdx + 1;
        nextEntriesList = existingEntries
          .slice(0, insertIndex)
          .concat([duplicatedEntry])
          .concat(existingEntries.slice(insertIndex));
        var nextMod = Object.assign({}, deepClone(mod), {
          id: mod.id,
          createdAt: modCreatedAt,
          enabled: mod.enabled === true,
          entries: nextEntriesList,
          legacyContentMigrated: true,
          entryConfigMigrated: true,
          updatedAt: Math.max(now, modCreatedAt)
        });
        targetModule = nextMod;
        return nextMod;
      }
      return mod;
    });

    if (!targetModule) {
      var notFoundModErr = new Error('未找到对应的提示词模块');
      notFoundModErr.code = 'MODULE_NOT_FOUND';
      throw notFoundModErr;
    }
    if (!duplicatedEntry || !Array.isArray(nextEntriesList)) {
      var notFoundEntryErr = new Error('未找到对应的提示词条目');
      notFoundEntryErr.code = 'ENTRY_NOT_FOUND';
      throw notFoundEntryErr;
    }

    var existingCreatedAt = Number(existingRaw.createdAt) || now;
    var nextUpdatedAt = Math.max(now, existingCreatedAt);
    var nextAdvancedConfig = Object.assign({}, existingAdv, {
      modulesInitialized: true,
      modules: nextModules
    });

    var updatedRecord = Object.assign({}, deepClone(existingRaw), {
      id: String(existingRaw.id || pid),
      userId: ownerUid,
      type: 'custom',
      isBuiltin: false,
      createdAt: existingCreatedAt,
      advancedConfig: nextAdvancedConfig,
      updatedAt: nextUpdatedAt
    });

    await dbPutConfig(storageKey, updatedRecord);
    return {
      preset: deepClone(updatedRecord),
      module: deepClone(targetModule),
      entry: deepClone(duplicatedEntry),
      sourceEntry: deepClone(sourceEntryCopy),
      insertIndex: insertIndex,
      entries: deepClone(nextEntriesList),
      modules: deepClone(nextModules)
    };
  }

  async function deleteDreamNarrativePresetModuleEntry(presetId, moduleId, entryId, options) {
    var pid = String(presetId || '').trim();
    if (!pid || pid === BUILTIN_DREAM_NARRATIVE_PRESET_ID) {
      var builtinErr = new Error('内置默认预设不支持删除提示词条目');
      builtinErr.code = 'BUILTIN_READONLY';
      throw builtinErr;
    }
    var mid = String(moduleId || '').trim();
    if (!mid) {
      var modIdErr = new Error('未找到对应的提示词模块');
      modIdErr.code = 'MODULE_NOT_FOUND';
      throw modIdErr;
    }
    var eid = String(entryId || '').trim();
    if (!eid) {
      var entryIdErr = new Error('未找到对应的提示词条目');
      entryIdErr.code = 'ENTRY_NOT_FOUND';
      throw entryIdErr;
    }
    var opts = options && typeof options === 'object' ? options : {};
    var uid = getCurrentUserId(opts.userId);

    var storageKey = KEYS.DREAM_NARRATIVE_PRESET_PREFIX + pid;
    var existingRaw = await dbGetConfig(storageKey);
    if (!existingRaw || typeof existingRaw !== 'object') {
      var missingErr = new Error('未找到对应的自定义预设');
      missingErr.code = 'NOT_FOUND';
      throw missingErr;
    }
    if (existingRaw.type === 'builtin' || existingRaw.isBuiltin === true || existingRaw.id === BUILTIN_DREAM_NARRATIVE_PRESET_ID) {
      var readonlyErr = new Error('内置默认预设不支持删除提示词条目');
      readonlyErr.code = 'BUILTIN_READONLY';
      throw readonlyErr;
    }
    var ownerUid = sanitizeUserId(existingRaw.userId);
    if (!ownerUid || ownerUid !== uid) {
      var forbiddenErr = new Error('无权编辑其他用户的预设');
      forbiddenErr.code = 'FORBIDDEN';
      throw forbiddenErr;
    }

    var existingAdv = existingRaw.advancedConfig && typeof existingRaw.advancedConfig === 'object'
      ? deepClone(existingRaw.advancedConfig)
      : {};
    var currentModules = Array.isArray(existingAdv.modules)
      ? getDreamNarrativePresetModules(existingRaw)
      : [];

    var now = Date.now();
    var targetModule = null;
    var deletedEntry = null;
    var deletedIndex = -1;
    var nextEntriesList = null;

    var nextModules = currentModules.map(function(mod) {
      if (mod.id === mid) {
        var modCreatedAt = Number(mod.createdAt) || now;
        var existingEntries = Array.isArray(mod.entries) ? deepClone(mod.entries) : [];
        var removeIdx = -1;
        for (var i = 0; i < existingEntries.length; i++) {
          if (existingEntries[i] && existingEntries[i].id === eid) {
            removeIdx = i;
            break;
          }
        }
        if (removeIdx < 0) {
          targetModule = mod;
          return mod;
        }
        deletedEntry = deepClone(existingEntries[removeIdx]);
        deletedIndex = removeIdx;
        nextEntriesList = existingEntries
          .slice(0, removeIdx)
          .concat(existingEntries.slice(removeIdx + 1));
        var nextMod = Object.assign({}, deepClone(mod), {
          id: mod.id,
          createdAt: modCreatedAt,
          enabled: mod.enabled === true,
          entries: nextEntriesList,
          legacyContentMigrated: true,
          entryConfigMigrated: true,
          updatedAt: Math.max(now, modCreatedAt)
        });
        targetModule = nextMod;
        return nextMod;
      }
      return mod;
    });

    if (!targetModule) {
      var notFoundModErr = new Error('未找到对应的提示词模块');
      notFoundModErr.code = 'MODULE_NOT_FOUND';
      throw notFoundModErr;
    }
    if (!deletedEntry || !Array.isArray(nextEntriesList)) {
      var notFoundEntryErr = new Error('未找到对应的提示词条目');
      notFoundEntryErr.code = 'ENTRY_NOT_FOUND';
      throw notFoundEntryErr;
    }

    var existingCreatedAt = Number(existingRaw.createdAt) || now;
    var nextUpdatedAt = Math.max(now, existingCreatedAt);
    var nextAdvancedConfig = Object.assign({}, existingAdv, {
      modulesInitialized: true,
      modules: nextModules
    });

    var updatedRecord = Object.assign({}, deepClone(existingRaw), {
      id: String(existingRaw.id || pid),
      userId: ownerUid,
      type: 'custom',
      isBuiltin: false,
      createdAt: existingCreatedAt,
      advancedConfig: nextAdvancedConfig,
      updatedAt: nextUpdatedAt
    });

    await dbPutConfig(storageKey, updatedRecord);
    return {
      preset: deepClone(updatedRecord),
      module: deepClone(targetModule),
      deletedEntry: deepClone(deletedEntry),
      deletedIndex: deletedIndex,
      entries: deepClone(nextEntriesList),
      modules: deepClone(nextModules)
    };
  }

  async function restoreDreamNarrativePresetModuleEntry(presetId, moduleId, entrySnapshot, insertIndex, options) {
    var pid = String(presetId || '').trim();
    if (!pid || pid === BUILTIN_DREAM_NARRATIVE_PRESET_ID) {
      var builtinErr = new Error('内置默认预设不支持恢复提示词条目');
      builtinErr.code = 'BUILTIN_READONLY';
      throw builtinErr;
    }
    var mid = String(moduleId || '').trim();
    if (!mid) {
      var modIdErr = new Error('未找到对应的提示词模块');
      modIdErr.code = 'MODULE_NOT_FOUND';
      throw modIdErr;
    }
    var snapId = entrySnapshot && typeof entrySnapshot === 'object' ? String(entrySnapshot.id || '').trim() : '';
    if (!snapId) {
      var invalidSnapErr = new Error('无法恢复无效的提示词条目数据');
      invalidSnapErr.code = 'INVALID_ENTRY_SNAPSHOT';
      throw invalidSnapErr;
    }
    var opts = options && typeof options === 'object' ? options : {};
    var uid = getCurrentUserId(opts.userId);

    var storageKey = KEYS.DREAM_NARRATIVE_PRESET_PREFIX + pid;
    var existingRaw = await dbGetConfig(storageKey);
    if (!existingRaw || typeof existingRaw !== 'object') {
      var missingErr = new Error('未找到对应的自定义预设');
      missingErr.code = 'NOT_FOUND';
      throw missingErr;
    }
    if (existingRaw.type === 'builtin' || existingRaw.isBuiltin === true || existingRaw.id === BUILTIN_DREAM_NARRATIVE_PRESET_ID) {
      var readonlyErr = new Error('内置默认预设不支持恢复提示词条目');
      readonlyErr.code = 'BUILTIN_READONLY';
      throw readonlyErr;
    }
    var ownerUid = sanitizeUserId(existingRaw.userId);
    if (!ownerUid || ownerUid !== uid) {
      var forbiddenErr = new Error('无权编辑其他用户的预设');
      forbiddenErr.code = 'FORBIDDEN';
      throw forbiddenErr;
    }

    var existingAdv = existingRaw.advancedConfig && typeof existingRaw.advancedConfig === 'object'
      ? deepClone(existingRaw.advancedConfig)
      : {};
    var currentModules = Array.isArray(existingAdv.modules)
      ? getDreamNarrativePresetModules(existingRaw)
      : [];

    var now = Date.now();
    var targetModule = null;
    var restoredEntry = null;
    var nextEntriesList = null;
    var finalInsertIdx = -1;

    var nextModules = currentModules.map(function(mod) {
      if (mod.id === mid) {
        var modCreatedAt = Number(mod.createdAt) || now;
        var existingEntries = Array.isArray(mod.entries) ? deepClone(mod.entries) : [];
        var alreadyIdx = -1;
        for (var i = 0; i < existingEntries.length; i++) {
          if (existingEntries[i] && existingEntries[i].id === snapId) {
            alreadyIdx = i;
            break;
          }
        }
        if (alreadyIdx >= 0) {
          restoredEntry = deepClone(existingEntries[alreadyIdx]);
          finalInsertIdx = alreadyIdx;
          nextEntriesList = existingEntries;
          targetModule = mod;
          return mod;
        }
        var snapCreatedAt = Number(entrySnapshot.createdAt) || now;
        var snapUpdatedAt = Number(entrySnapshot.updatedAt) || snapCreatedAt;
        restoredEntry = Object.assign({}, deepClone(entrySnapshot), {
          id: snapId,
          title: String(entrySnapshot.title || '').trim() || '未命名提示词',
          content: typeof entrySnapshot.content === 'string' ? entrySnapshot.content : '',
          enabled: isDreamPromptEntryEnabled(entrySnapshot),
          injectionPosition: getDreamPromptEntryInjectionPosition(entrySnapshot),
          priority: getDreamPromptEntryPriority(entrySnapshot),
          createdAt: snapCreatedAt,
          updatedAt: snapUpdatedAt
        });
        var rawIdx = Number(insertIndex);
        finalInsertIdx = Number.isFinite(rawIdx)
          ? Math.max(0, Math.min(existingEntries.length, Math.floor(rawIdx)))
          : existingEntries.length;
        nextEntriesList = existingEntries
          .slice(0, finalInsertIdx)
          .concat([restoredEntry])
          .concat(existingEntries.slice(finalInsertIdx));
        var nextMod = Object.assign({}, deepClone(mod), {
          id: mod.id,
          createdAt: modCreatedAt,
          enabled: mod.enabled === true,
          entries: nextEntriesList,
          legacyContentMigrated: true,
          entryConfigMigrated: true,
          updatedAt: Math.max(now, modCreatedAt)
        });
        targetModule = nextMod;
        return nextMod;
      }
      return mod;
    });

    if (!targetModule || !restoredEntry || !Array.isArray(nextEntriesList)) {
      var notFoundModErr = new Error('未找到对应的提示词模块');
      notFoundModErr.code = 'MODULE_NOT_FOUND';
      throw notFoundModErr;
    }

    var existingCreatedAt = Number(existingRaw.createdAt) || now;
    var nextUpdatedAt = Math.max(now, existingCreatedAt);
    var nextAdvancedConfig = Object.assign({}, existingAdv, {
      modulesInitialized: true,
      modules: nextModules
    });

    var updatedRecord = Object.assign({}, deepClone(existingRaw), {
      id: String(existingRaw.id || pid),
      userId: ownerUid,
      type: 'custom',
      isBuiltin: false,
      createdAt: existingCreatedAt,
      advancedConfig: nextAdvancedConfig,
      updatedAt: nextUpdatedAt
    });

    await dbPutConfig(storageKey, updatedRecord);
    return {
      preset: deepClone(updatedRecord),
      module: deepClone(targetModule),
      entry: deepClone(restoredEntry),
      insertIndex: finalInsertIdx,
      entries: deepClone(nextEntriesList),
      modules: deepClone(nextModules)
    };
  }

  async function deleteDreamStory(storyId) {
    var sid = String(storyId || '').trim();
    if (!sid) return false;
    var existing = null;
    try {
      existing = await getDreamStory(sid);
    } catch (_) {}
    var linkedFontAssetId = existing && existing.appearanceConfig && existing.appearanceConfig.fontAssetId
      ? String(existing.appearanceConfig.fontAssetId).trim()
      : '';
    var linkedBgAssetId = existing && existing.appearanceConfig && existing.appearanceConfig.backgroundImageAssetId
      ? String(existing.appearanceConfig.backgroundImageAssetId).trim()
      : '';
    var linkedUserAvatarId = existing && existing.appearanceConfig && existing.appearanceConfig.userAvatarAssetId
      ? String(existing.appearanceConfig.userAvatarAssetId).trim()
      : '';
    var linkedAiAvatarId = existing && existing.appearanceConfig && existing.appearanceConfig.aiAvatarAssetId
      ? String(existing.appearanceConfig.aiAvatarAssetId).trim()
      : '';
    var linkedBubbleIds = collectStoryBubbleAssetIds(existing);
    try {
      await deleteDreamFontAssetsByStoryId(sid, linkedFontAssetId);
    } catch (_) {}
    try {
      await deleteDreamBgAssetsByStoryId(sid, linkedBgAssetId);
    } catch (_) {}
    try {
      await deleteDreamAvatarAssetsByStoryId(sid, [linkedUserAvatarId, linkedAiAvatarId]);
    } catch (_) {}
    try {
      await deleteDreamBubbleAssetsByStoryId(sid, linkedBubbleIds);
    } catch (_) {}
    var ids = await listDreamStoryIds();
    var nextIds = ids.filter(function(item) {
      return item !== sid;
    });
    await dbDeleteConfig(KEYS.DREAM_STORY_PREFIX + sid);
    await dbPutConfig(KEYS.DREAM_STORY_IDS, nextIds);
    return true;
  }

  function cleanDreamAppearanceString(val, fallback) {
    if (val === undefined || val === null) return fallback || '';
    var str = String(val).trim();
    if (!str || str === 'undefined' || str === 'null' || str === '[object Object]') {
      return fallback || '';
    }
    return str;
  }

  function sanitizeDreamCustomCssText(rawCss) {
    if (rawCss === undefined || rawCss === null) return '';
    var str = String(rawCss);
    if (!str.trim() || str.trim() === 'undefined' || str.trim() === 'null' || str.trim() === '[object Object]') {
      return '';
    }
    str = str
      .replace(/<script[\s\S]*?>[\s\S]*?<\/script>/gi, '')
      .replace(/<\/?(?:script|style|iframe|object|embed|svg|img|html|body|head|link|meta)[^>]*>/gi, '')
      .replace(/@import\s+[^;]+;?/gi, '')
      .replace(/expression\s*\([^)]*\)/gi, '')
      .replace(/(?:javascript|vbscript)\s*:/gi, '')
      .replace(/data\s*:\s*text\/html[^;)"']*/gi, '');
    return str.trim();
  }

  function normalizeLocalDreamAppearanceConfig(raw) {
    var src = raw && typeof raw === 'object' ? raw : {};
    var rawOpacity = src.bgOpacity !== undefined && src.bgOpacity !== null && src.bgOpacity !== ''
      ? Number(src.bgOpacity)
      : 1;
    var bgOpacity = Number.isFinite(rawOpacity) ? Math.max(0, Math.min(1, rawOpacity)) : 1;

    var bgDisplayMode = cleanDreamAppearanceString(src.bgDisplayMode, 'cover');
    if (bgDisplayMode !== 'cover' && bgDisplayMode !== 'contain' && bgDisplayMode !== 'repeat' && bgDisplayMode !== 'center') {
      bgDisplayMode = 'cover';
    }

    var rawFontSize = src.fontSize !== undefined && src.fontSize !== null ? String(src.fontSize).trim() : '';
    var fontSize = '';
    if (rawFontSize) {
      var cleanFs = cleanDreamAppearanceString(rawFontSize, '');
      if (/^\d+(\.\d+)?$/.test(cleanFs)) {
        var numFs = Math.max(12, Math.min(24, parseFloat(cleanFs)));
        fontSize = numFs + 'px';
      } else {
        var pxMatch = cleanFs.match(/^(\d+(?:\.\d+)?)px$/i);
        if (pxMatch) {
          var pxVal = Math.max(12, Math.min(24, parseFloat(pxMatch[1])));
          fontSize = pxVal + 'px';
        } else if (/^\d+(\.\d+)?(rem|em|%)$/i.test(cleanFs)) {
          fontSize = cleanFs;
        }
      }
    }

    var fontWeight = cleanDreamAppearanceString(src.fontWeight, '400');
    if (['300', '400', '500', '600', '700', 'normal', 'bold'].indexOf(fontWeight) === -1) {
      fontWeight = '400';
    }

    var lineHeight = cleanDreamAppearanceString(src.lineHeight, '1.65');
    if (!/^\d+(\.\d+)?(px|rem|em|%)?$/i.test(lineHeight)) {
      lineHeight = '1.65';
    }

    var bubbleShape = cleanDreamAppearanceString(src.bubbleShape, 'tail');
    if (bubbleShape !== 'standard' && bubbleShape !== 'tail' && bubbleShape !== 'pill' && bubbleShape !== 'sharp') {
      bubbleShape = 'tail';
    }

    var bubbleRadius = cleanDreamAppearanceString(src.bubbleRadius, '16px');
    if (!/^\d+(\.\d+)?(px|rem|em|%)$/i.test(bubbleRadius)) {
      bubbleRadius = '16px';
    }

    var bubblePadding = cleanDreamAppearanceString(src.bubblePadding, '12px 15px');
    if (!/^\d+(\.\d+)?(px|rem|em)(\s+\d+(\.\d+)?(px|rem|em))?$/i.test(bubblePadding)) {
      bubblePadding = '12px 15px';
    }

    var bubbleMaxWidth = cleanDreamAppearanceString(src.bubbleMaxWidth, '86%');
    if (!/^\d+(\.\d+)?(%|px|rem|em)$/i.test(bubbleMaxWidth)) {
      bubbleMaxWidth = '86%';
    }

    var avatarShape = cleanDreamAppearanceString(src.avatarShape, 'circle');
    if (avatarShape !== 'circle' && avatarShape !== 'rounded' && avatarShape !== 'square') {
      avatarShape = 'circle';
    }

    var avatarSize = cleanDreamAppearanceString(src.avatarSize, '36px');
    if (!/^\d+(\.\d+)?(px|rem|em|%)$/i.test(avatarSize)) {
      avatarSize = '36px';
    }

    var messageSpacing = cleanDreamAppearanceString(src.messageSpacing, '14px');
    if (!/^\d+(\.\d+)?(px|rem|em|%)$/i.test(messageSpacing)) {
      messageSpacing = '14px';
    }

    var rawUserBubbleBg = src.userBubbleColor !== undefined ? src.userBubbleColor : src.bubbleBgUser;
    if (!rawUserBubbleBg && src.bubbleBgUser) {
      rawUserBubbleBg = src.bubbleBgUser;
    }
    var cleanUserBubbleColor = cleanDreamAppearanceString(rawUserBubbleBg, '');

    var rawUserTextCol = src.userTextColor !== undefined ? src.userTextColor : src.bubbleColorUser;
    if (!rawUserTextCol && src.bubbleColorUser) {
      rawUserTextCol = src.bubbleColorUser;
    }
    var cleanUserTextColor = cleanDreamAppearanceString(rawUserTextCol, '');

    var rawAiBubbleBg = src.aiBubbleColor !== undefined
      ? src.aiBubbleColor
      : (src.bubbleBgAssistant !== undefined ? src.bubbleBgAssistant : src.bubbleBgAsst);
    if (!rawAiBubbleBg && (src.bubbleBgAssistant || src.bubbleBgAsst)) {
      rawAiBubbleBg = src.bubbleBgAssistant || src.bubbleBgAsst;
    }
    var cleanAiBubbleColor = cleanDreamAppearanceString(rawAiBubbleBg, '');

    var rawAiTextCol = src.aiTextColor !== undefined
      ? src.aiTextColor
      : (src.bubbleColorAssistant !== undefined ? src.bubbleColorAssistant : src.bubbleColorAsst);
    if (!rawAiTextCol && (src.bubbleColorAssistant || src.bubbleColorAsst)) {
      rawAiTextCol = src.bubbleColorAssistant || src.bubbleColorAsst;
    }
    var cleanAiTextColor = cleanDreamAppearanceString(rawAiTextCol, '');

    var rawFontSourceType = cleanDreamAppearanceString(src.fontSourceType, '').toLowerCase();
    var fontSourceType = (rawFontSourceType === 'upload' || rawFontSourceType === 'url') ? rawFontSourceType : '';
    var fontName = cleanDreamAppearanceString(src.fontName, '');
    var fontAssetId = cleanDreamAppearanceString(src.fontAssetId, '');
    var fontUrl = cleanDreamAppearanceString(src.fontUrl, '');
    var fontFormat = cleanDreamAppearanceString(src.fontFormat, '').toLowerCase();
    if (['truetype', 'opentype', 'woff', 'woff2'].indexOf(fontFormat) === -1) {
      fontFormat = '';
    }
    var fontFamily = cleanDreamAppearanceString(src.fontFamily, '');
    if (!fontSourceType) {
      if (fontAssetId) {
        fontSourceType = 'upload';
      } else if (fontUrl) {
        fontSourceType = 'url';
      }
    }
    if (fontSourceType === 'upload' && !fontAssetId) {
      fontSourceType = '';
      fontName = '';
      fontFamily = '';
    } else if (fontSourceType === 'url' && !fontUrl) {
      fontSourceType = '';
      fontName = '';
      fontFamily = '';
    }

    var showAvatars = src.showAvatars === true || src.showAvatars === 'true';

    var rawUserAvaSource = cleanDreamAppearanceString(src.userAvatarSourceType, '').toLowerCase();
    var userAvatarSourceType = (rawUserAvaSource === 'upload' || rawUserAvaSource === 'url') ? rawUserAvaSource : '';
    var userAvatarAssetId = cleanDreamAppearanceString(src.userAvatarAssetId, '');
    var userAvatarUrl = cleanDreamAppearanceString(src.userAvatarUrl, '');
    var userAvatarName = cleanDreamAppearanceString(src.userAvatarName, '');
    if (!userAvatarSourceType) {
      if (userAvatarAssetId) userAvatarSourceType = 'upload';
      else if (userAvatarUrl) userAvatarSourceType = 'url';
    }
    if (userAvatarSourceType === 'upload' && !userAvatarAssetId) {
      userAvatarSourceType = '';
      userAvatarName = '';
    } else if (userAvatarSourceType === 'url' && !userAvatarUrl) {
      userAvatarSourceType = '';
      userAvatarName = '';
    }

    var rawAiAvaSource = cleanDreamAppearanceString(src.aiAvatarSourceType, '').toLowerCase();
    var aiAvatarSourceType = (rawAiAvaSource === 'upload' || rawAiAvaSource === 'url') ? rawAiAvaSource : '';
    var aiAvatarAssetId = cleanDreamAppearanceString(src.aiAvatarAssetId, '');
    var aiAvatarUrl = cleanDreamAppearanceString(src.aiAvatarUrl, '');
    var aiAvatarName = cleanDreamAppearanceString(src.aiAvatarName, '');
    if (!aiAvatarSourceType) {
      if (aiAvatarAssetId) aiAvatarSourceType = 'upload';
      else if (aiAvatarUrl) aiAvatarSourceType = 'url';
    }
    if (aiAvatarSourceType === 'upload' && !aiAvatarAssetId) {
      aiAvatarSourceType = '';
      aiAvatarName = '';
    } else if (aiAvatarSourceType === 'url' && !aiAvatarUrl) {
      aiAvatarSourceType = '';
      aiAvatarName = '';
    }

    var nineSliceEnabled = src.nineSliceEnabled === true || src.nineSliceEnabled === 'true';
    var nineSliceActiveTab = cleanDreamAppearanceString(src.nineSliceActiveTab, 'user').toLowerCase() === 'ai' ? 'ai' : 'user';
    var userBubbleAssetId = cleanDreamAppearanceString(src.userBubbleAssetId, '');
    var userBubbleAssetName = cleanDreamAppearanceString(src.userBubbleAssetName, '');
    var userBubbleAssetSize = Number(src.userBubbleAssetSize) || 0;
    var userBubbleAssetWidth = userBubbleAssetId ? Math.max(0, Math.round(Number(src.userBubbleAssetWidth) || 0)) : 0;
    var userBubbleAssetHeight = userBubbleAssetId ? Math.max(0, Math.round(Number(src.userBubbleAssetHeight) || 0)) : 0;
    var userBubbleOriginalAssetId = userBubbleAssetId
      ? (cleanDreamAppearanceString(src.userBubbleOriginalAssetId, '') || userBubbleAssetId)
      : '';
    var userBubbleOriginalWidth = userBubbleOriginalAssetId
      ? (Math.max(0, Math.round(Number(src.userBubbleOriginalWidth) || 0)) || userBubbleAssetWidth)
      : 0;
    var userBubbleOriginalHeight = userBubbleOriginalAssetId
      ? (Math.max(0, Math.round(Number(src.userBubbleOriginalHeight) || 0)) || userBubbleAssetHeight)
      : 0;
    var aiBubbleAssetId = cleanDreamAppearanceString(src.aiBubbleAssetId, '');
    var aiBubbleAssetName = cleanDreamAppearanceString(src.aiBubbleAssetName, '');
    var aiBubbleAssetSize = Number(src.aiBubbleAssetSize) || 0;
    var aiBubbleAssetWidth = aiBubbleAssetId ? Math.max(0, Math.round(Number(src.aiBubbleAssetWidth) || 0)) : 0;
    var aiBubbleAssetHeight = aiBubbleAssetId ? Math.max(0, Math.round(Number(src.aiBubbleAssetHeight) || 0)) : 0;
    var aiBubbleOriginalAssetId = aiBubbleAssetId
      ? (cleanDreamAppearanceString(src.aiBubbleOriginalAssetId, '') || aiBubbleAssetId)
      : '';
    var aiBubbleOriginalWidth = aiBubbleOriginalAssetId
      ? (Math.max(0, Math.round(Number(src.aiBubbleOriginalWidth) || 0)) || aiBubbleAssetWidth)
      : 0;
    var aiBubbleOriginalHeight = aiBubbleOriginalAssetId
      ? (Math.max(0, Math.round(Number(src.aiBubbleOriginalHeight) || 0)) || aiBubbleAssetHeight)
      : 0;
    if (userBubbleAssetId && !userBubbleAssetName) userBubbleAssetName = '用户九图气泡';
    if (aiBubbleAssetId && !aiBubbleAssetName) aiBubbleAssetName = 'AI九图气泡';

    function normalizeStoredNineSlice(rawSlice, hasAsset, width, height) {
      if (!hasAsset || !rawSlice || typeof rawSlice !== 'object') return null;
      var lRaw = Number(rawSlice.left);
      var rRaw = Number(rawSlice.right);
      var tRaw = Number(rawSlice.top);
      var bRaw = Number(rawSlice.bottom);
      if (!Number.isFinite(lRaw) || !Number.isFinite(rRaw) || !Number.isFinite(tRaw) || !Number.isFinite(bRaw)) {
        return null;
      }
      var left = Math.max(0, Math.round(lRaw));
      var right = Math.max(0, Math.round(rRaw));
      var top = Math.max(0, Math.round(tRaw));
      var bottom = Math.max(0, Math.round(bRaw));
      if (width > 0) {
        var maxH = Math.max(0, width - 1);
        left = Math.min(left, maxH);
        right = Math.min(right, maxH);
        if (left + right > maxH) {
          var exX = left + right - maxH;
          var halfX = Math.floor(exX / 2);
          left = Math.max(0, left - halfX);
          right = Math.max(0, right - (exX - halfX));
          if (left + right > maxH) right = Math.max(0, maxH - left);
        }
      }
      if (height > 0) {
        var maxV = Math.max(0, height - 1);
        top = Math.min(top, maxV);
        bottom = Math.min(bottom, maxV);
        if (top + bottom > maxV) {
          var exY = top + bottom - maxV;
          var halfY = Math.floor(exY / 2);
          top = Math.max(0, top - halfY);
          bottom = Math.max(0, bottom - (exY - halfY));
          if (top + bottom > maxV) bottom = Math.max(0, maxV - top);
        }
      }
      return { left: left, right: right, top: top, bottom: bottom };
    }

    function normalizeStoredCropRect(rawRect, hasAsset, origW, origH) {
      if (!hasAsset || !rawRect || typeof rawRect !== 'object') return null;
      var xRaw = Number(rawRect.x);
      var yRaw = Number(rawRect.y);
      var wRaw = Number(rawRect.width);
      var hRaw = Number(rawRect.height);
      if (!Number.isFinite(xRaw) || !Number.isFinite(yRaw) || !Number.isFinite(wRaw) || !Number.isFinite(hRaw)) {
        return null;
      }
      var x = Math.max(0, Math.round(xRaw));
      var y = Math.max(0, Math.round(yRaw));
      var w = Math.round(wRaw);
      var h = Math.round(hRaw);
      if (w < 1 || h < 1) return null;
      if (origW > 0) {
        if (x >= origW) return null;
        w = Math.min(w, origW - x);
      }
      if (origH > 0) {
        if (y >= origH) return null;
        h = Math.min(h, origH - y);
      }
      if (w < 1 || h < 1) return null;
      return { x: x, y: y, width: w, height: h };
    }

    function normalizeStoredBubblePadding(rawPad) {
      if (!rawPad || typeof rawPad !== 'object') return null;
      var defaults = { top: 16, bottom: 16, left: 20, right: 20 };
      var hasAnyFinite = false;
      var out = {};
      ['top', 'bottom', 'left', 'right'].forEach(function(k) {
        var n = Number(rawPad[k]);
        if (rawPad[k] !== undefined && rawPad[k] !== null && rawPad[k] !== '' && Number.isFinite(n)) {
          hasAnyFinite = true;
          out[k] = Math.max(0, Math.min(80, Math.round(n)));
        } else {
          out[k] = defaults[k];
        }
      });
      return hasAnyFinite ? out : null;
    }

    var userBubbleSlice = normalizeStoredNineSlice(
      src.userBubbleSlice,
      !!userBubbleAssetId,
      userBubbleAssetWidth,
      userBubbleAssetHeight
    );
    var aiBubbleSlice = normalizeStoredNineSlice(
      src.aiBubbleSlice,
      !!aiBubbleAssetId,
      aiBubbleAssetWidth,
      aiBubbleAssetHeight
    );
    var userBubbleCropRect = normalizeStoredCropRect(
      src.userBubbleCropRect,
      !!userBubbleAssetId,
      userBubbleOriginalWidth,
      userBubbleOriginalHeight
    );
    var aiBubbleCropRect = normalizeStoredCropRect(
      src.aiBubbleCropRect,
      !!aiBubbleAssetId,
      aiBubbleOriginalWidth,
      aiBubbleOriginalHeight
    );
    var userBubblePadding = normalizeStoredBubblePadding(src.userBubblePadding);
    var aiBubblePadding = normalizeStoredBubblePadding(src.aiBubblePadding);

    return {
      themeId: cleanDreamAppearanceString(src.themeId || src.id, 'default'),
      themeName: cleanDreamAppearanceString(src.themeName || src.name, '默认主题'),
      backgroundColor: cleanDreamAppearanceString(src.backgroundColor, ''),
      backgroundImage: cleanDreamAppearanceString(src.backgroundImage, ''),
      backgroundImageAssetId: cleanDreamAppearanceString(src.backgroundImageAssetId, ''),
      backgroundImageName: cleanDreamAppearanceString(src.backgroundImageName, ''),
      bgOpacity: bgOpacity,
      bgDisplayMode: bgDisplayMode,
      textColor: cleanDreamAppearanceString(src.textColor, ''),
      fontSourceType: fontSourceType,
      fontName: fontName,
      fontAssetId: fontAssetId,
      fontUrl: fontUrl,
      fontFormat: fontFormat,
      fontFamily: fontFamily,
      fontSize: fontSize,
      fontWeight: fontWeight,
      lineHeight: lineHeight,
      bubbleShape: bubbleShape,
      userBubbleColor: cleanUserBubbleColor,
      bubbleBgUser: cleanUserBubbleColor,
      userTextColor: cleanUserTextColor,
      bubbleColorUser: cleanUserTextColor,
      aiBubbleColor: cleanAiBubbleColor,
      bubbleBgAssistant: cleanAiBubbleColor,
      aiTextColor: cleanAiTextColor,
      bubbleColorAssistant: cleanAiTextColor,
      bubbleRadius: bubbleRadius,
      bubblePadding: bubblePadding,
      bubbleMaxWidth: bubbleMaxWidth,
      avatarShape: avatarShape,
      avatarSize: avatarSize,
      showAvatars: showAvatars,
      userAvatarSourceType: userAvatarSourceType,
      userAvatarAssetId: userAvatarAssetId,
      userAvatarUrl: userAvatarUrl,
      userAvatarName: userAvatarName,
      aiAvatarSourceType: aiAvatarSourceType,
      aiAvatarAssetId: aiAvatarAssetId,
      aiAvatarUrl: aiAvatarUrl,
      aiAvatarName: aiAvatarName,
      nineSliceEnabled: nineSliceEnabled,
      nineSliceActiveTab: nineSliceActiveTab,
      userBubbleAssetId: userBubbleAssetId,
      userBubbleAssetName: userBubbleAssetName,
      userBubbleAssetSize: userBubbleAssetSize,
      userBubbleAssetWidth: userBubbleAssetWidth,
      userBubbleAssetHeight: userBubbleAssetHeight,
      userBubbleOriginalAssetId: userBubbleOriginalAssetId,
      userBubbleOriginalWidth: userBubbleOriginalWidth,
      userBubbleOriginalHeight: userBubbleOriginalHeight,
      userBubbleCropRect: userBubbleCropRect,
      userBubbleSlice: userBubbleSlice,
      userBubblePadding: userBubblePadding,
      aiBubbleAssetId: aiBubbleAssetId,
      aiBubbleAssetName: aiBubbleAssetName,
      aiBubbleAssetSize: aiBubbleAssetSize,
      aiBubbleAssetWidth: aiBubbleAssetWidth,
      aiBubbleAssetHeight: aiBubbleAssetHeight,
      aiBubbleOriginalAssetId: aiBubbleOriginalAssetId,
      aiBubbleOriginalWidth: aiBubbleOriginalWidth,
      aiBubbleOriginalHeight: aiBubbleOriginalHeight,
      aiBubbleCropRect: aiBubbleCropRect,
      aiBubbleSlice: aiBubbleSlice,
      aiBubblePadding: aiBubblePadding,
      messageSpacing: messageSpacing,
      layoutMode: cleanDreamAppearanceString(src.layoutMode, 'standard'),
      showStatusBar: src.showStatusBar !== false && src.showStatusBar !== 'false',
      showInfoCard: src.showInfoCard !== false && src.showInfoCard !== 'false',
      customCss: sanitizeDreamCustomCssText(src.customCss)
    };
  }

  function exportDreamThemePackage(appearanceOrStory) {
    var src = appearanceOrStory && typeof appearanceOrStory === 'object' ? appearanceOrStory : {};
    var appCfg = src.appearanceConfig || (src.themeId ? src : {});
    var normalized = normalizeLocalDreamAppearanceConfig(appCfg);
    var exportedAt = Date.now();
    return {
      exportType: 'wanwan_dream_weave_theme',
      exportVersion: 1,
      exportedAt: exportedAt,
      exportedAtISO: new Date(exportedAt).toISOString(),
      themeName: normalized.themeName || '织梦美化方案',
      appearanceConfig: normalized
    };
  }

  function validateDreamThemeImportPayload(rawInput) {
    var parsed = null;
    if (typeof rawInput === 'string') {
      var trimmed = rawInput.trim();
      if (!trimmed) {
        return { ok: false, error: '美化包文件内容为空，请选择有效的织梦美化包 JSON 文件。' };
      }
      try {
        parsed = JSON.parse(trimmed);
      } catch (_) {
        return { ok: false, error: '文件格式错误：无法解析 JSON 内容。' };
      }
    } else if (rawInput && typeof rawInput === 'object' && !Array.isArray(rawInput)) {
      parsed = rawInput;
    } else {
      return { ok: false, error: '文件格式错误：不是有效的 JSON 对象结构。' };
    }

    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return { ok: false, error: '文件格式错误：根结构必须是美化包 JSON 对象。' };
    }

    if (parsed.exportType && parsed.exportType !== 'wanwan_dream_weave_theme' && parsed.exportType !== 'wanwan-dream-weave-theme') {
      return { ok: false, error: '文件格式错误：该文件不是织梦美化包导出文件（exportType 不匹配）。' };
    }

    var appCfgRaw = parsed.appearanceConfig || parsed;
    var normalizedCfg = normalizeLocalDreamAppearanceConfig(appCfgRaw);

    return {
      ok: true,
      themeName: String(parsed.themeName || normalizedCfg.themeName || '导入美化方案').trim(),
      appearanceConfig: normalizedCfg
    };
  }

  async function exportDreamStoryData(storyOrId) {
    var sid = '';
    var fallbackObj = null;
    if (typeof storyOrId === 'string') {
      sid = storyOrId.trim();
    } else if (storyOrId && typeof storyOrId === 'object') {
      sid = String(storyOrId.id || '').trim();
      fallbackObj = storyOrId;
    }
    var stored = sid ? await getDreamStory(sid) : null;
    var mergedSource = stored
      ? Object.assign({}, stored, fallbackObj || {}, {
          id: stored.id,
          createdAt: stored.createdAt || (fallbackObj && fallbackObj.createdAt),
          updatedAt: (fallbackObj && fallbackObj.updatedAt) || stored.updatedAt
        })
      : fallbackObj;
    if (!mergedSource || typeof mergedSource !== 'object') {
      return null;
    }
    var normalized = normalizeDreamStoryRecord(mergedSource, sid || mergedSource.id);
    var exportWritingStylesLib = [];
    try {
      exportWritingStylesLib = await listDreamWritingStyles();
    } catch (_) {}
    var activeWritingStylesForExport = resolveDreamStoryActiveWritingStyles(normalized, exportWritingStylesLib);
    var exportWritingStyleCfg = normalizeDreamWritingStyleConfig(normalized.writingStyleConfig, normalized.replyLengthConfig);
    exportWritingStyleCfg.enabledStylesSnapshot = deepClone(activeWritingStylesForExport);
    var exportedAt = Date.now();
    return {
      exportType: 'wanwan_dream_weave_story',
      exportVersion: 1,
      exportedAt: exportedAt,
      exportedAtISO: new Date(exportedAt).toISOString(),
      storyInfo: {
        id: normalized.id,
        storyTitle: normalized.storyTitle,
        roleName: normalized.roleName,
        chatTitle: normalized.chatTitle,
        sourcePresetId: normalized.sourcePresetId,
        dreamPresetId: normalized.dreamPresetId || BUILTIN_DREAM_NARRATIVE_PRESET_ID,
        projectId: normalized.projectId || '',
        modelOverride: normalized.modelOverride || '',
        createdAt: normalized.createdAt,
        updatedAt: normalized.updatedAt
      },
      id: normalized.id,
      storyTitle: normalized.storyTitle,
      roleName: normalized.roleName,
      sourcePresetId: normalized.sourcePresetId,
      dreamPresetId: normalized.dreamPresetId || BUILTIN_DREAM_NARRATIVE_PRESET_ID,
      presetSnapshot: normalized.presetSnapshot ? deepClone(normalized.presetSnapshot) : null,
      ifStorySetting: normalized.ifStorySetting || '',
      messages: deepClone(normalized.messages || []),
      shortTermMemories: deepClone(normalized.shortTermMemories || []),
      longTermMemories: deepClone(normalized.longTermMemories || []),
      permanentMemories: deepClone(normalized.permanentMemories || []),
      storySettings: {
        ifStorySetting: normalized.ifStorySetting || '',
        dreamPresetId: normalized.dreamPresetId || BUILTIN_DREAM_NARRATIVE_PRESET_ID,
        replyLengthConfig: deepClone(normalized.replyLengthConfig),
        writingStyleConfig: exportWritingStyleCfg,
        promptConfig: normalized.promptConfig
          ? deepClone(normalized.promptConfig)
          : {
              ifStorySetting: normalized.ifStorySetting || ''
            },
        appearanceConfig: normalized.appearanceConfig ? deepClone(normalized.appearanceConfig) : null
      },
      replyLengthConfig: deepClone(normalized.replyLengthConfig),
      writingStyleConfig: exportWritingStyleCfg,
      createdAt: normalized.createdAt,
      updatedAt: normalized.updatedAt
    };
  }

  async function validateDreamStoryImportPayload(rawInput) {
    var parsed = null;
    if (typeof rawInput === 'string') {
      var trimmed = rawInput.trim();
      if (!trimmed) {
        return { ok: false, error: '所选文件内容为空，请选择有效的织梦故事导出 JSON 文件。' };
      }
      try {
        parsed = JSON.parse(trimmed);
      } catch (_) {
        return { ok: false, error: '文件格式错误：无法解析 JSON 内容，请确认文件未被损坏。' };
      }
    } else if (rawInput && typeof rawInput === 'object' && !Array.isArray(rawInput)) {
      parsed = rawInput;
    } else {
      return { ok: false, error: '文件格式错误：不是有效的 JSON 对象结构。' };
    }

    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return { ok: false, error: '文件格式错误：根结构必须是织梦故事 JSON 对象。' };
    }

    if (
      parsed.exportType &&
      parsed.exportType !== 'wanwan_dream_weave_story' &&
      parsed.exportType !== 'wanwan-dream-weave-story'
    ) {
      return { ok: false, error: '文件格式错误：该 JSON 文件不是织梦故事导出文件（exportType 不匹配）。' };
    }

    var storyInfo = (parsed.storyInfo && typeof parsed.storyInfo === 'object' && !Array.isArray(parsed.storyInfo))
      ? parsed.storyInfo
      : {};
    var storySettings = (parsed.storySettings && typeof parsed.storySettings === 'object' && !Array.isArray(parsed.storySettings))
      ? parsed.storySettings
      : {};

    var hasDreamSignature =
      parsed.exportType === 'wanwan_dream_weave_story' ||
      parsed.exportType === 'wanwan-dream-weave-story' ||
      Object.prototype.hasOwnProperty.call(parsed, 'ifStorySetting') ||
      Object.prototype.hasOwnProperty.call(storySettings, 'ifStorySetting') ||
      Object.prototype.hasOwnProperty.call(parsed, 'shortTermMemories') ||
      Object.prototype.hasOwnProperty.call(parsed, 'longTermMemories') ||
      Object.prototype.hasOwnProperty.call(parsed, 'permanentMemories');

    if (!hasDreamSignature) {
      return { ok: false, error: '数据不完整：未检测到织梦故事结构标识或 IF 故事设定字段。' };
    }

    if (!Array.isArray(parsed.messages)) {
      return { ok: false, error: '数据不完整：缺少剧情消息记录列表（messages 字段缺失或格式不正确）。' };
    }

    for (var mi = 0; mi < parsed.messages.length; mi++) {
      var mItem = parsed.messages[mi];
      if (!mItem || typeof mItem !== 'object' || (mItem.role !== 'user' && mItem.role !== 'assistant')) {
        return { ok: false, error: '数据不完整：第 ' + (mi + 1) + ' 条剧情消息缺少有效的角色（role）或内容结构。' };
      }
    }

    if (parsed.shortTermMemories !== undefined && !Array.isArray(parsed.shortTermMemories)) {
      return { ok: false, error: '数据格式错误：短期记忆（shortTermMemories）必须是数组。' };
    }
    if (parsed.longTermMemories !== undefined && !Array.isArray(parsed.longTermMemories)) {
      return { ok: false, error: '数据格式错误：长期记忆（longTermMemories）必须是数组。' };
    }
    if (parsed.permanentMemories !== undefined && !Array.isArray(parsed.permanentMemories)) {
      return { ok: false, error: '数据格式错误：永久记忆（permanentMemories）必须是数组。' };
    }

    var rawPresetSnapshot = (parsed.presetSnapshot && typeof parsed.presetSnapshot === 'object' && !Array.isArray(parsed.presetSnapshot))
      ? deepClone(parsed.presetSnapshot)
      : ((parsed.preset && typeof parsed.preset === 'object' && !Array.isArray(parsed.preset)) ? deepClone(parsed.preset) : null);

    var rawStoryTitle = String(parsed.storyTitle || storyInfo.storyTitle || '').trim();
    var rawRoleName = String(
      parsed.roleName ||
      storyInfo.roleName ||
      (rawPresetSnapshot && rawPresetSnapshot.name) ||
      storyInfo.chatTitle ||
      parsed.chatTitle ||
      ''
    ).trim();
    var rawIfSetting = String(
      parsed.ifStorySetting != null
        ? parsed.ifStorySetting
        : (storySettings.ifStorySetting != null ? storySettings.ifStorySetting : '')
    ).trim();

    if (!rawStoryTitle && !rawIfSetting) {
      return { ok: false, error: '数据不完整：故事标题（storyTitle）与 IF 故事设定（ifStorySetting）不能同时为空。' };
    }
    if (!rawRoleName && !rawPresetSnapshot) {
      return { ok: false, error: '数据不完整：缺少关联角色信息或角色预设快照（roleName / presetSnapshot）。' };
    }

    var originalId = String(parsed.id || storyInfo.id || '').trim();
    var sourcePresetId = String(
      parsed.sourcePresetId ||
      storyInfo.sourcePresetId ||
      parsed.presetId ||
      (rawPresetSnapshot && rawPresetSnapshot.id) ||
      ''
    ).trim();

    var rawReplyLen = parsed.replyLengthConfig ||
      storySettings.replyLengthConfig ||
      (storySettings.writingStyleConfig && storySettings.writingStyleConfig.replyLengthConfig) ||
      null;
    var rawWritingStyle = (parsed.writingStyleConfig && typeof parsed.writingStyleConfig === 'object')
      ? parsed.writingStyleConfig
      : ((storySettings.writingStyleConfig && typeof storySettings.writingStyleConfig === 'object') ? storySettings.writingStyleConfig : null);
    var rawPromptConfig = (parsed.promptConfig && typeof parsed.promptConfig === 'object')
      ? parsed.promptConfig
      : ((storySettings.promptConfig && typeof storySettings.promptConfig === 'object') ? storySettings.promptConfig : null);
    var rawAppearanceConfig = (parsed.appearanceConfig && typeof parsed.appearanceConfig === 'object')
      ? parsed.appearanceConfig
      : ((storySettings.appearanceConfig && typeof storySettings.appearanceConfig === 'object') ? storySettings.appearanceConfig : null);

    var rawDreamPresetId = String(
      parsed.dreamPresetId ||
      storyInfo.dreamPresetId ||
      storySettings.dreamPresetId ||
      ''
    ).trim();

    var candidateRecord = normalizeDreamStoryRecord({
      id: generateDreamStoryId(),
      sourcePresetId: sourcePresetId,
      presetId: sourcePresetId,
      dreamPresetId: rawDreamPresetId,
      roleName: rawRoleName || '未命名角色',
      chatTitle: String(storyInfo.chatTitle || parsed.chatTitle || rawRoleName || '未命名角色').trim(),
      presetSnapshot: rawPresetSnapshot,
      projectId: String(parsed.projectId || storyInfo.projectId || '').trim(),
      modelOverride: String(parsed.modelOverride || storyInfo.modelOverride || '').trim(),
      storyTitle: rawStoryTitle,
      ifStorySetting: rawIfSetting,
      replyLengthConfig: rawReplyLen,
      writingStyleConfig: rawWritingStyle,
      promptConfig: rawPromptConfig,
      appearanceConfig: rawAppearanceConfig,
      messages: parsed.messages,
      shortTermMemories: parsed.shortTermMemories || [],
      longTermMemories: parsed.longTermMemories || [],
      permanentMemories: parsed.permanentMemories || [],
      createdAt: Number(parsed.createdAt || storyInfo.createdAt) || Date.now(),
      updatedAt: Date.now()
    });

    var existingStories = await listDreamStories();
    var duplicateStories = existingStories.filter(function(st) {
      if (!st) return false;
      if (originalId && st.id === originalId) return true;
      var sameTitle = String(st.storyTitle || '').trim() === candidateRecord.storyTitle;
      var sameRole = String(st.roleName || '').trim() === candidateRecord.roleName;
      var sameIf = String(st.ifStorySetting || '').trim() === candidateRecord.ifStorySetting;
      if (sameTitle && sameRole && sameIf) return true;
      if (sameTitle && sameRole) return true;
      return false;
    });

    return {
      ok: true,
      originalId: originalId,
      candidateRecord: candidateRecord,
      duplicateStories: duplicateStories,
      hasDuplicate: duplicateStories.length > 0
    };
  }

  async function importDreamStoryData(rawInput) {
    var check = (rawInput && rawInput.ok === true && rawInput.candidateRecord)
      ? rawInput
      : await validateDreamStoryImportPayload(rawInput);

    if (!check || !check.ok || !check.candidateRecord) {
      throw new Error((check && check.error) || '导入数据校验失败，无法创建故事存档。');
    }

    var existingIds = await listDreamStoryIds();
    var newStoryId = generateDreamStoryId();
    while (existingIds.indexOf(newStoryId) !== -1) {
      newStoryId = generateDreamStoryId();
    }

    var newStoryNum = await allocateNextDreamStoryNumber();

    var now = Date.now();
    var finalStory = normalizeDreamStoryRecord(Object.assign({}, check.candidateRecord, {
      id: newStoryId,
      storyNumber: newStoryNum,
      updatedAt: now
    }), newStoryId);

    // 兼容导入：若导入故事包含本地文风库尚未存在的启用文风，自动补录到本地文风库以便编辑管理
    try {
      var importedSnaps = finalStory.writingStyleConfig && Array.isArray(finalStory.writingStyleConfig.enabledStylesSnapshot)
        ? finalStory.writingStyleConfig.enabledStylesSnapshot
        : [];
      if (importedSnaps.length > 0) {
        var uid = getCurrentUserId();
        var curLib = await listDreamWritingStyles({ userId: uid });
        var curLibIds = {};
        for (var li = 0; li < curLib.length; li++) {
          if (curLib[li] && curLib[li].id) curLibIds[curLib[li].id] = true;
        }
        var libChanged = false;
        for (var si = 0; si < importedSnaps.length; si++) {
          var sItem = importedSnaps[si];
          if (!sItem || !sItem.id || curLibIds[sItem.id]) continue;
          var normItem = normalizeDreamWritingStyleItem(sItem, now);
          if (normItem) {
            curLib.push(normItem);
            curLibIds[normItem.id] = true;
            libChanged = true;
          }
        }
        if (libChanged) {
          await dbPutConfig(KEYS.DREAM_WRITING_STYLES_PREFIX + uid, curLib);
          await dbPutConfig(KEYS.DREAM_WRITING_STYLES_INIT_PREFIX + uid, true);
        }
      }
    } catch (_) {}

    await dbPutConfig(KEYS.DREAM_STORY_PREFIX + finalStory.id, finalStory);
    var nextIds = existingIds.filter(function(idItem) { return idItem !== finalStory.id; });
    nextIds.unshift(finalStory.id);
    await dbPutConfig(KEYS.DREAM_STORY_IDS, nextIds);

    return finalStory;
  }

  async function appendDreamStoryShortTermMemory(storyId, memoryContent) {
    var sid = String(storyId || '').trim();
    var content = String(memoryContent || '').trim();
    if (!sid || !content) return null;
    var existing = await getDreamStory(sid);
    if (!existing) return null;
    var list = Array.isArray(existing.shortTermMemories) ? existing.shortTermMemories.slice() : [];
    list.push({
      id: 'dream_stm_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6),
      content: content,
      createdAt: Date.now()
    });
    return await saveDreamStory(Object.assign({}, existing, {
      shortTermMemories: normalizeDreamShortTermMemories(list)
    }));
  }

  async function archiveDreamStoryLongTermMemory(storyId, volumeContent, sourceCount) {
    var sid = String(storyId || '').trim();
    var content = String(volumeContent || '').trim();
    if (!sid || !content) return null;
    var existing = await getDreamStory(sid);
    if (!existing) return null;
    var ltmList = Array.isArray(existing.longTermMemories) ? existing.longTermMemories.slice() : [];
    var nextVolIndex = ltmList.length + 1;
    ltmList.push({
      volumeIndex: nextVolIndex,
      volumeLabel: '第' + nextVolIndex + '卷',
      id: 'dream_ltm_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6),
      content: content,
      sourceCount: Number(sourceCount) || 10,
      archived: false,
      archivedGroupIndex: 0,
      archivedAt: 0,
      createdAt: Date.now()
    });
    return await saveDreamStory(Object.assign({}, existing, {
      longTermMemories: normalizeDreamLongTermMemories(ltmList),
      shortTermMemories: []
    }));
  }

  async function archiveDreamStoryPermanentMemory(storyId, groupContent, sourceVolumeIds, sourceVolumeIndices) {
    var sid = String(storyId || '').trim();
    var content = String(groupContent || '').trim();
    if (!sid || !content) return null;
    var existing = await getDreamStory(sid);
    if (!existing) return null;
    var pmList = Array.isArray(existing.permanentMemories) ? existing.permanentMemories.slice() : [];
    var ltmList = Array.isArray(existing.longTermMemories) ? existing.longTermMemories.slice() : [];
    var volIds = Array.isArray(sourceVolumeIds) ? sourceVolumeIds : [];
    var volIndices = Array.isArray(sourceVolumeIndices) ? sourceVolumeIndices : [];
    var nextGroupNum = pmList.length + 1;
    var now = Date.now();
    pmList.push({
      groupIndex: nextGroupNum,
      groupLabel: '第' + nextGroupNum + '组',
      id: 'dream_pm_' + now + '_' + Math.random().toString(36).slice(2, 6),
      content: content,
      sourceCount: volIds.length || volIndices.length || 10,
      sourceVolumeIds: volIds,
      sourceVolumeIndices: volIndices,
      createdAt: now
    });
    var updatedLtm = ltmList.map(function(vol) {
      var matched = (vol.id && volIds.indexOf(vol.id) !== -1) ||
        (vol.volumeIndex && volIndices.indexOf(vol.volumeIndex) !== -1);
      if (matched) {
        return Object.assign({}, vol, {
          archived: true,
          archivedGroupIndex: nextGroupNum,
          archivedAt: now
        });
      }
      return vol;
    });
    return await saveDreamStory(Object.assign({}, existing, {
      permanentMemories: normalizeDreamPermanentMemories(pmList),
      longTermMemories: normalizeDreamLongTermMemories(updatedLtm)
    }));
  }

  // ===== 项目基础管理存储实现（8-A1） =====
  function generateProjectId() {
    return 'proj_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6);
  }

  function normalizeProjectRecord(raw, forcedId) {
    var src = raw && typeof raw === 'object' ? raw : {};
    var now = Date.now();
    return {
      id: String(forcedId || src.id || generateProjectId()),
      name: String(src.name || '新项目').trim() || '新项目',
      description: String(src.description || '').trim(),
      icon: String(src.icon || 'fa-solid fa-folder').trim(),
      color: String(src.color || '#ec4899').trim(),
      pinned: Boolean(src.pinned),
      pinnedAt: Number(src.pinnedAt) || 0,
      allowGlobalLibrary: Boolean(src.allowGlobalLibrary),
      // 后续阶段扩展预留字段（8-A1 暂不启用对应 UI 与引擎逻辑）
      defaultPresetId: String(src.defaultPresetId || '').trim(),
      instructions: String(src.instructions || '').trim(),
      systemPrompt: String(src.systemPrompt || src.instructions || '').trim(),
      documentIds: Array.isArray(src.documentIds) ? src.documentIds.slice() : [],
      memoryConfig: src.memoryConfig && typeof src.memoryConfig === 'object' ? Object.assign({}, src.memoryConfig) : null,
      sharedContext: src.sharedContext && typeof src.sharedContext === 'object' ? Object.assign({}, src.sharedContext) : null,
      pluginSettings: src.pluginSettings && typeof src.pluginSettings === 'object' ? Object.assign({}, src.pluginSettings) : null,
      createdAt: Number(src.createdAt) || now,
      updatedAt: Number(src.updatedAt) || now
    };
  }

  async function listProjects() {
    var ids = await dbGetConfig(KEYS.PROJECT_IDS);
    if (!Array.isArray(ids)) ids = [];
    var items = [];
    for (var i = 0; i < ids.length; i++) {
      var id = ids[i];
      var raw = await dbGetConfig(KEYS.PROJECT_PREFIX + id);
      if (raw && typeof raw === 'object') {
        items.push(normalizeProjectRecord(raw, id));
      }
    }
    items.sort(function(a, b) {
      var ap = a.pinned ? 1 : 0;
      var bp = b.pinned ? 1 : 0;
      if (ap !== bp) return bp - ap;
      if (ap && bp) {
        var pa = a.pinnedAt || a.createdAt || 0;
        var pb = b.pinnedAt || b.createdAt || 0;
        if (pa !== pb) return pb - pa;
        return String(a.id || '').localeCompare(String(b.id || ''));
      }
      return (b.updatedAt || 0) - (a.updatedAt || 0);
    });
    return items;
  }

  async function getProject(id) {
    if (!id) return null;
    var raw = await dbGetConfig(KEYS.PROJECT_PREFIX + id);
    if (!raw || typeof raw !== 'object') return null;
    return normalizeProjectRecord(raw, id);
  }

  async function createProject(data) {
    var ids = await dbGetConfig(KEYS.PROJECT_IDS);
    if (!Array.isArray(ids)) ids = [];
    var now = Date.now();
    var src = data && typeof data === 'object' ? data : {};
    var proj = normalizeProjectRecord(Object.assign({}, src, {
      createdAt: now,
      updatedAt: now
    }));
    await dbPutConfig(KEYS.PROJECT_PREFIX + proj.id, proj);
    if (ids.indexOf(proj.id) === -1) {
      ids.unshift(proj.id);
      await dbPutConfig(KEYS.PROJECT_IDS, ids);
    }
    return proj;
  }

  async function updateProject(id, patch) {
    if (!id) return null;
    var existing = await getProject(id);
    if (!existing) return null;
    var src = patch && typeof patch === 'object' ? patch : {};
    var updated = normalizeProjectRecord(Object.assign({}, existing, src, {
      id: existing.id,
      createdAt: existing.createdAt,
      updatedAt: Date.now()
    }), existing.id);
    await dbPutConfig(KEYS.PROJECT_PREFIX + updated.id, updated);
    return updated;
  }

  async function renameProject(id, nextName) {
    var clean = String(nextName || '').trim();
    if (!id || !clean) return null;
    return updateProject(id, { name: clean });
  }

  async function togglePinProject(id) {
    if (!id) return null;
    var existing = await getProject(id);
    if (!existing) return null;
    var nextPinned = !existing.pinned;
    var updated = normalizeProjectRecord(Object.assign({}, existing, {
      pinned: nextPinned,
      pinnedAt: nextPinned ? Date.now() : 0
    }), existing.id);
    await dbPutConfig(KEYS.PROJECT_PREFIX + updated.id, updated);
    return updated;
  }

  async function listProjectChats(projectId) {
    var pid = String(projectId || '').trim();
    if (!pid) return [];
    var all = await listChats();
    return all.filter(function(c) { return c && c.projectId === pid; });
  }

  async function assignChatToProject(chatId, projectId, options) {
    if (!chatId) return null;
    var opts = options && typeof options === 'object' ? options : {};
    var pid = String(projectId || '').trim();
    var proj = null;
    if (pid) {
      proj = await getProject(pid);
      if (!proj) throw new Error('目标项目不存在');
    }
    var chat = await getChat(chatId);
    if (!chat) return null;
    chat.projectId = pid;
    // 默认保留聊天原有预设；仅当用户明确选择改用项目默认预设时才覆盖
    if (pid && opts.applyProjectPreset && proj && proj.defaultPresetId) {
      var targetPreset = await getPreset(proj.defaultPresetId);
      if (targetPreset) {
        chat.presetId = targetPreset.id;
        chat.presetSnapshot = buildPresetSnapshot(targetPreset);
      }
    }
    chat.updatedAt = Date.now();
    return saveChat(chat);
  }

  async function removeChatFromProject(chatId) {
    return assignChatToProject(chatId, '');
  }

  async function deleteProject(id, deleteChatsFlag) {
    if (!id) return false;
    var ids = await dbGetConfig(KEYS.PROJECT_IDS);
    if (!Array.isArray(ids)) ids = [];
    var idx = ids.indexOf(id);
    if (idx !== -1) {
      ids.splice(idx, 1);
      await dbPutConfig(KEYS.PROJECT_IDS, ids);
    }
    await dbDeleteConfig(KEYS.PROJECT_PREFIX + id);

    var chats = await listChats();
    for (var i = 0; i < chats.length; i++) {
      var c = chats[i];
      if (c.projectId === id) {
        if (deleteChatsFlag) {
          await deleteChat(c.id);
        } else {
          c.projectId = '';
          c.updatedAt = Date.now();
          await saveChat(c);
        }
      }
    }

    var projDocIds = await dbGetConfig(KEYS.PROJECT_DOC_IDS_PREFIX + id);
    if (Array.isArray(projDocIds)) {
      for (var pd = 0; pd < projDocIds.length; pd++) {
        await dbDeleteConfig(KEYS.PROJECT_DOC_PREFIX + projDocIds[pd]);
      }
    }
    await dbDeleteConfig(KEYS.PROJECT_DOC_IDS_PREFIX + id);

    var map = await dbGetConfig('aiw_all_project_docs') || {};
    var changed = false;
    Object.keys(map).forEach(function(did) {
      if (map[did] && map[did].projectId === id) {
        delete map[did];
        changed = true;
      }
    });
    if (changed) {
      await dbPutConfig('aiw_all_project_docs', map);
    }

    // 清理项目专属记忆（防止产生孤立可检索记忆）
    var projMems = await listMemories({ projectId: id });
    for (var pm = 0; pm < projMems.length; pm++) {
      await deleteMemory(projMems[pm].id);
    }

    // 清理项目独立记忆设置
    await dbDeleteConfig(KEYS.PROJECT_MEMORY_SETTINGS_PREFIX + id);

    // 清理项目待处理记忆/摘要任务
    var taskList = await dbGetConfig(KEYS.MEMORY_TASKS);
    if (Array.isArray(taskList) && taskList.length) {
      var keptTasks = taskList.filter(function(t) {
        return !t || String(t.projectId || '').trim() !== id;
      });
      if (keptTasks.length !== taskList.length) {
        await dbPutConfig(KEYS.MEMORY_TASKS, keptTasks);
      }
    }

    return true;
  }

  var MAX_PROJECT_DOC_CHARS = 300000;

  function chunkProjectDocumentText(text, options) {
    var opts = options && typeof options === 'object' ? options : {};
    var chunkSize = Math.max(200, Number(opts.chunkSize) || 600);
    var overlap = Math.min(Math.floor(chunkSize / 3), Math.max(0, Number(opts.overlap) || 80));
    var raw = String(text || '').replace(/\r\n/g, '\n').trim();
    if (!raw) return [];
    if (raw.length <= chunkSize) {
      return [{ index: 0, startOffset: 0, endOffset: raw.length, text: raw }];
    }
    var chunks = [];
    var pos = 0;
    var idx = 0;
    while (pos < raw.length && idx < 1000) {
      var end = Math.min(raw.length, pos + chunkSize);
      if (end < raw.length) {
        var breakPos = raw.lastIndexOf('\n', end);
        if (breakPos <= pos + Math.floor(chunkSize * 0.5)) {
          breakPos = raw.lastIndexOf('。', end);
        }
        if (breakPos <= pos + Math.floor(chunkSize * 0.5)) {
          breakPos = raw.lastIndexOf('. ', end);
        }
        if (breakPos > pos + Math.floor(chunkSize * 0.5)) {
          end = breakPos + 1;
        }
      }
      var slice = raw.slice(pos, end).trim();
      if (slice) {
        chunks.push({ index: idx++, startOffset: pos, endOffset: end, text: slice });
      }
      if (end >= raw.length) break;
      pos = Math.max(pos + 1, end - overlap);
    }
    return chunks;
  }

  async function chunkProjectDocumentTextAsync(text, options) {
    var raw = String(text || '').replace(/\r\n/g, '\n').trim();
    if (raw.length <= 20000) {
      return chunkProjectDocumentText(raw, options);
    }
    // 大文本分批让出事件循环，避免阻塞聊天页面
    var opts = options && typeof options === 'object' ? options : {};
    var chunkSize = Math.max(200, Number(opts.chunkSize) || 600);
    var overlap = Math.min(Math.floor(chunkSize / 3), Math.max(0, Number(opts.overlap) || 80));
    var chunks = [];
    var pos = 0;
    var idx = 0;
    while (pos < raw.length && idx < 1000) {
      var end = Math.min(raw.length, pos + chunkSize);
      if (end < raw.length) {
        var breakPos = raw.lastIndexOf('\n', end);
        if (breakPos <= pos + Math.floor(chunkSize * 0.5)) breakPos = raw.lastIndexOf('。', end);
        if (breakPos > pos + Math.floor(chunkSize * 0.5)) end = breakPos + 1;
      }
      var slice = raw.slice(pos, end).trim();
      if (slice) {
        chunks.push({ index: idx++, startOffset: pos, endOffset: end, text: slice });
      }
      if (end >= raw.length) break;
      pos = Math.max(pos + 1, end - overlap);
      if (idx % 30 === 0) {
        await new Promise(function(r) { setTimeout(r, 0); });
      }
    }
    return chunks;
  }

  function normalizeProjectDocRecord(raw, forcedId) {
    var src = raw && typeof raw === 'object' ? raw : {};
    var content = String(src.content || '');
    return {
      id: String(forcedId || src.id || ''),
      projectId: String(src.projectId || '').trim(),
      name: String(src.name || '未命名文档'),
      type: String(src.type || 'txt').toLowerCase(),
      size: Number(src.size) || 0,
      content: content,
      chunks: Array.isArray(src.chunks) ? src.chunks : chunkProjectDocumentText(content),
      createdAt: Number(src.createdAt) || Date.now(),
      updatedAt: Number(src.updatedAt) || Date.now()
    };
  }

  async function listProjectDocuments(projectId) {
    var pid = String(projectId || '').trim();
    if (!pid) return [];
    var seen = {};
    var list = [];

    var ids = await dbGetConfig(KEYS.PROJECT_DOC_IDS_PREFIX + pid);
    if (Array.isArray(ids)) {
      for (var i = 0; i < ids.length; i++) {
        var did = ids[i];
        var raw = await dbGetConfig(KEYS.PROJECT_DOC_PREFIX + did);
        if (raw && typeof raw === 'object' && String(raw.projectId || '').trim() === pid) {
          seen[did] = true;
          list.push(normalizeProjectDocRecord(raw, did));
        }
      }
    }

    // 兼容旧版 aiw_all_project_docs
    var legacyMap = await dbGetConfig('aiw_all_project_docs') || {};
    Object.keys(legacyMap).forEach(function(did) {
      if (seen[did]) return;
      var doc = legacyMap[did];
      if (doc && String(doc.projectId || '').trim() === pid) {
        seen[did] = true;
        list.push(normalizeProjectDocRecord(doc, did));
      }
    });

    list.sort(function(a, b) { return (b.updatedAt || 0) - (a.updatedAt || 0); });
    return list;
  }

  async function getProjectDocument(docId, expectedProjectId) {
    if (!docId) return null;
    var raw = await dbGetConfig(KEYS.PROJECT_DOC_PREFIX + docId);
    if (!raw) {
      var legacyMap = await dbGetConfig('aiw_all_project_docs') || {};
      raw = legacyMap[docId] || null;
    }
    if (!raw || typeof raw !== 'object') return null;
    var doc = normalizeProjectDocRecord(raw, docId);
    if (expectedProjectId !== undefined) {
      var expPid = String(expectedProjectId || '').trim();
      if (!expPid || doc.projectId !== expPid) return null;
    }
    return doc;
  }

  async function saveProjectDocument(docData) {
    var src = docData && typeof docData === 'object' ? docData : {};
    var projectId = String(src.projectId || '').trim();
    if (!projectId) throw new Error('资料未绑定项目');
    var rawContent = String(src.content || '').trim();
    if (!rawContent) throw new Error('文件内容为空，无法保存');
    if (rawContent.length > MAX_PROJECT_DOC_CHARS) {
      throw new Error('文件文本超过单文件上限（' + MAX_PROJECT_DOC_CHARS + ' 字），请拆分后上传');
    }

    var docId = src.id || ('doc_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6));
    var now = Date.now();
    var chunks = Array.isArray(src.chunks) ? src.chunks : await chunkProjectDocumentTextAsync(rawContent);
    var doc = normalizeProjectDocRecord({
      id: docId,
      projectId: projectId,
      name: String(src.name || '未命名文档').trim() || '未命名文档',
      type: String(src.type || 'txt'),
      size: Number(src.size) || rawContent.length,
      content: rawContent,
      chunks: chunks,
      createdAt: src.createdAt || now,
      updatedAt: now
    }, docId);

    try {
      await dbPutConfig(KEYS.PROJECT_DOC_PREFIX + docId, doc);
      var ids = await dbGetConfig(KEYS.PROJECT_DOC_IDS_PREFIX + projectId);
      if (!Array.isArray(ids)) ids = [];
      if (ids.indexOf(docId) === -1) {
        ids.unshift(docId);
        await dbPutConfig(KEYS.PROJECT_DOC_IDS_PREFIX + projectId, ids);
      }
    } catch (err) {
      var errMsg = (err && err.message) ? err.message : String(err || '');
      if (/quota|exceeded|storage/i.test(errMsg) || (err && err.name === 'QuotaExceededError')) {
        throw new Error('浏览器本地存储空间不足，请删除部分旧资料或上传更小的文件');
      }
      throw err;
    }
    return doc;
  }

  async function renameProjectDocument(docId, newName, expectedProjectId) {
    var doc = await getProjectDocument(docId, expectedProjectId);
    if (!doc) return null;
    doc.name = String(newName || '').trim().slice(0, 100) || '未命名文档';
    doc.updatedAt = Date.now();
    await dbPutConfig(KEYS.PROJECT_DOC_PREFIX + docId, doc);
    var legacyMap = await dbGetConfig('aiw_all_project_docs') || {};
    if (legacyMap[docId]) {
      legacyMap[docId].name = doc.name;
      legacyMap[docId].updatedAt = doc.updatedAt;
      await dbPutConfig('aiw_all_project_docs', legacyMap);
    }
    return doc;
  }

  async function deleteProjectDocument(docId, expectedProjectId) {
    if (!docId) return false;
    var doc = await getProjectDocument(docId, expectedProjectId);
    if (!doc && expectedProjectId !== undefined) return false;
    var pid = doc ? doc.projectId : '';
    await dbDeleteConfig(KEYS.PROJECT_DOC_PREFIX + docId);
    if (pid) {
      var ids = await dbGetConfig(KEYS.PROJECT_DOC_IDS_PREFIX + pid);
      if (Array.isArray(ids)) {
        var idx = ids.indexOf(docId);
        if (idx !== -1) {
          ids.splice(idx, 1);
          await dbPutConfig(KEYS.PROJECT_DOC_IDS_PREFIX + pid, ids);
        }
      }
    }
    var legacyMap = await dbGetConfig('aiw_all_project_docs') || {};
    if (legacyMap[docId]) {
      delete legacyMap[docId];
      await dbPutConfig('aiw_all_project_docs', legacyMap);
    }
    return true;
  }

  function extractDocQueryTokens(query) {
    var q = String(query || '').toLowerCase().trim();
    if (!q) return [];
    var tokens = [];
    var seen = {};
    var add = function(t) {
      if (t && !seen[t]) {
        seen[t] = true;
        tokens.push(t);
      }
    };
    var enWords = q.match(/[a-z0-9_.-]{2,}/g) || [];
    enWords.forEach(add);
    var zhRuns = q.match(/[\u4e00-\u9fa5]{2,}/g) || [];
    zhRuns.forEach(function(run) {
      add(run);
      for (var i = 0; i < run.length - 1; i++) {
        add(run.slice(i, i + 2));
      }
    });
    return tokens;
  }

  async function listProjectDocumentManifest(projectId) {
    var pid = String(projectId || '').trim();
    if (!pid) return [];
    var docs = await listProjectDocuments(pid);
    return docs.map(function(doc) {
      var chunks = Array.isArray(doc.chunks) && doc.chunks.length ? doc.chunks : chunkProjectDocumentText(doc.content);
      return {
        id: doc.id,
        name: doc.name,
        type: doc.type,
        size: doc.size,
        totalChunks: chunks.length,
        createdAt: doc.createdAt,
        updatedAt: doc.updatedAt
      };
    });
  }

  async function readProjectDocumentSegment(projectId, fileNameOrDocId, startChunk, count) {
    var pid = String(projectId || '').trim();
    var target = String(fileNameOrDocId || '').trim();
    if (!pid || !target) return null;
    var docs = await listProjectDocuments(pid);
    var targetLower = target.toLowerCase();
    var doc = docs.find(function(d) {
      return d && d.projectId === pid && (d.id === target || String(d.name || '').toLowerCase() === targetLower);
    });
    if (!doc) {
      doc = docs.find(function(d) {
        return d && d.projectId === pid && String(d.name || '').toLowerCase().indexOf(targetLower) !== -1;
      });
    }
    if (!doc) return null;
    var chunks = Array.isArray(doc.chunks) && doc.chunks.length ? doc.chunks : chunkProjectDocumentText(doc.content);
    var total = chunks.length;
    var startIdx = Math.max(0, (Number(startChunk) || 1) - 1);
    var segCount = Math.max(1, Math.min(3, Number(count) || 2));
    var endIdx = Math.min(total, startIdx + segCount);
    var segments = [];
    var used = 0;
    for (var i = startIdx; i < endIdx; i++) {
      var txt = String(chunks[i] && chunks[i].text || '').slice(0, 700);
      if (used + txt.length > 1800 && segments.length > 0) break;
      segments.push({
        chunkIndex: i,
        chunkPosition: (i + 1) + '/' + total,
        text: txt
      });
      used += txt.length;
    }
    return {
      docId: doc.id,
      docName: doc.name,
      docType: doc.type,
      totalChunks: total,
      hasMore: endIdx < total,
      nextStartChunk: endIdx < total ? (endIdx + 1) : null,
      segments: segments
    };
  }

  async function searchProjectDocuments(projectId, query, options) {
    var pid = String(projectId || '').trim();
    var q = String(query || '').trim();
    if (!pid || !q) return [];
    var opts = options && typeof options === 'object' ? options : {};
    var maxChunks = Math.max(1, Math.min(8, Number(opts.maxChunks) || 4));
    var maxTotalChars = Math.max(400, Math.min(2600, Number(opts.maxTotalChars) || 1800));
    var fileFilter = String(opts.fileName || '').trim().toLowerCase();

    var docs = await listProjectDocuments(pid);
    if (!docs.length) return [];

    var tokens = extractDocQueryTokens(q);
    var qLower = q.toLowerCase();
    var scored = [];

    for (var d = 0; d < docs.length; d++) {
      var doc = docs[d];
      if (!doc || doc.projectId !== pid) continue;
      var nameLower = String(doc.name || '').toLowerCase();
      if (fileFilter && nameLower.indexOf(fileFilter) === -1 && doc.id !== opts.fileName) continue;
      var chunks = Array.isArray(doc.chunks) && doc.chunks.length ? doc.chunks : chunkProjectDocumentText(doc.content);
      var nameBoost = 0;
      for (var nt = 0; nt < tokens.length; nt++) {
        if (nameLower.indexOf(tokens[nt]) !== -1) nameBoost += 2.0;
      }

      for (var c = 0; c < chunks.length; c++) {
        var ch = chunks[c];
        var txt = String(ch && ch.text || '').trim();
        if (!txt) continue;
        var txtLower = txt.toLowerCase();
        var score = nameBoost;
        if (qLower.length >= 2 && txtLower.indexOf(qLower) !== -1) {
          score += 5.0;
        }
        var hitCount = 0;
        for (var t = 0; t < tokens.length; t++) {
          if (txtLower.indexOf(tokens[t]) !== -1) {
            hitCount++;
            score += tokens[t].length >= 3 ? 2.0 : 1.2;
          }
        }
        if (hitCount > 0 || score >= 2.0) {
          scored.push({
            docId: doc.id,
            docName: doc.name,
            docType: doc.type,
            chunkIndex: (typeof ch.index === 'number' ? ch.index : c),
            totalChunks: chunks.length,
            snippet: txt.slice(0, 620),
            score: score
          });
        }
      }
    }

    scored.sort(function(a, b) { return b.score - a.score; });

    var picked = [];
    var seenKeys = {};
    var usedChars = 0;
    for (var k = 0; k < scored.length && picked.length < maxChunks; k++) {
      var item = scored[k];
      var dedupKey = item.docId + ':' + item.chunkIndex;
      if (seenKeys[dedupKey]) continue;
      if (usedChars + item.snippet.length > maxTotalChars && picked.length > 0) break;
      seenKeys[dedupKey] = true;
      picked.push(item);
      usedChars += item.snippet.length;
    }
    return picked;
  }

  // ===== 全局资料库与统一文件资产存储实现（支持聊天附件自动归档与哈希去重） =====
  function generateGlobalDocId() {
    return 'gdoc_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6);
  }

  function generateFileAssetId() {
    return 'file_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6);
  }

  function detectRealFileType(file, headerBytes) {
    var name = String((file && file.name) || '').trim();
    var ext = name.indexOf('.') !== -1 ? name.split('.').pop().toLowerCase() : '';
    var mime = String((file && file.type) || '').toLowerCase().trim();

    if (headerBytes && headerBytes.length >= 4) {
      var b0 = headerBytes[0], b1 = headerBytes[1], b2 = headerBytes[2], b3 = headerBytes[3];
      // %PDF-
      if (b0 === 0x25 && b1 === 0x50 && b2 === 0x44 && b3 === 0x46) {
        return { ext: 'pdf', mimeType: mime || 'application/pdf' };
      }
      // PNG
      if (b0 === 0x89 && b1 === 0x50 && b2 === 0x4E && b3 === 0x47) {
        return { ext: 'png', mimeType: mime || 'image/png' };
      }
      // JPEG
      if (b0 === 0xFF && b1 === 0xD8 && b2 === 0xFF) {
        return { ext: (ext === 'jpeg' ? 'jpeg' : 'jpg'), mimeType: mime || 'image/jpeg' };
      }
      // GIF
      if (b0 === 0x47 && b1 === 0x49 && b2 === 0x46 && b3 === 0x38) {
        return { ext: 'gif', mimeType: mime || 'image/gif' };
      }
      // WEBP (RIFF....WEBP)
      if (b0 === 0x52 && b1 === 0x49 && b2 === 0x46 && b3 === 0x46 && headerBytes.length >= 12 &&
          headerBytes[8] === 0x57 && headerBytes[9] === 0x45 && headerBytes[10] === 0x42 && headerBytes[11] === 0x50) {
        return { ext: 'webp', mimeType: mime || 'image/webp' };
      }
      // ZIP-based Office formats (PK) -> distinguish by mime or ext
      if (b0 === 0x50 && b1 === 0x4B && b2 === 0x03 && b3 === 0x04) {
        if (mime.indexOf('wordprocessingml') !== -1 || ext === 'docx') return { ext: 'docx', mimeType: mime || 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' };
        if (mime.indexOf('spreadsheetml') !== -1 || ext === 'xlsx') return { ext: 'xlsx', mimeType: mime || 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' };
        if (mime.indexOf('presentationml') !== -1 || ext === 'pptx') return { ext: 'pptx', mimeType: mime || 'application/vnd.openxmlformats-officedocument.presentationml.presentation' };
      }
      // Legacy OLE2 Office (.doc/.xls/.ppt)
      if (b0 === 0xD0 && b1 === 0xCF && b2 === 0x11 && b3 === 0xE0) {
        if (mime.indexOf('msword') !== -1 || ext === 'doc') return { ext: 'doc', mimeType: mime || 'application/msword' };
        if (mime.indexOf('ms-excel') !== -1 || ext === 'xls') return { ext: 'xls', mimeType: mime || 'application/vnd.ms-excel' };
        if (mime.indexOf('ms-powerpoint') !== -1 || ext === 'ppt') return { ext: 'ppt', mimeType: mime || 'application/vnd.ms-powerpoint' };
      }
    }

    if (mime === 'application/pdf') return { ext: 'pdf', mimeType: mime };
    if (mime === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document') return { ext: 'docx', mimeType: mime };
    if (mime === 'application/msword') return { ext: 'doc', mimeType: mime };
    if (mime === 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet') return { ext: 'xlsx', mimeType: mime };
    if (mime === 'application/vnd.ms-excel') return { ext: 'xls', mimeType: mime };
    if (mime === 'text/csv') return { ext: 'csv', mimeType: mime };
    if (mime === 'application/vnd.openxmlformats-officedocument.presentationml.presentation') return { ext: 'pptx', mimeType: mime };
    if (mime === 'application/vnd.ms-powerpoint') return { ext: 'ppt', mimeType: mime };
    if (mime === 'text/markdown') return { ext: 'md', mimeType: mime };
    if (mime === 'text/plain' && ext !== 'md' && ext !== 'markdown' && ext !== 'csv') return { ext: 'txt', mimeType: mime };
    if (mime.indexOf('image/') === 0) return { ext: ext || mime.split('/')[1] || 'png', mimeType: mime };

    return { ext: ext || 'bin', mimeType: mime || 'application/octet-stream' };
  }

  function classifyFileCategory(ext, mimeType) {
    var e = String(ext || '').toLowerCase().trim();
    var m = String(mimeType || '').toLowerCase().trim();
    if (e === 'pdf' || m === 'application/pdf') return 'PDF';
    if (e === 'doc' || e === 'docx' || m.indexOf('word') !== -1) return 'Word';
    if (e === 'txt' || (m === 'text/plain' && e !== 'md' && e !== 'markdown' && e !== 'csv')) return 'TXT';
    if (e === 'md' || e === 'markdown' || m === 'text/markdown') return 'Markdown';
    if (e === 'xls' || e === 'xlsx' || e === 'csv' || m.indexOf('excel') !== -1 || m.indexOf('spreadsheet') !== -1 || m === 'text/csv') return 'Excel';
    if (e === 'ppt' || e === 'pptx' || m.indexOf('powerpoint') !== -1 || m.indexOf('presentation') !== -1) return 'PowerPoint';
    if (e === 'png' || e === 'jpg' || e === 'jpeg' || e === 'webp' || e === 'gif' || m.indexOf('image/') === 0) return '图片';
    return '其他';
  }

  async function computeFileHash(bytesOrText) {
    var bytes = null;
    if (typeof bytesOrText === 'string') {
      var arr = [];
      for (var i = 0; i < bytesOrText.length; i++) {
        arr.push(bytesOrText.charCodeAt(i) & 0xff);
      }
      bytes = new Uint8Array(arr);
    } else if (bytesOrText instanceof Uint8Array) {
      bytes = bytesOrText;
    } else if (bytesOrText && bytesOrText.byteLength !== undefined) {
      bytes = new Uint8Array(bytesOrText);
    } else {
      bytes = new Uint8Array(0);
    }

    if (global.crypto && global.crypto.subtle && typeof global.crypto.subtle.digest === 'function') {
      try {
        var digest = await global.crypto.subtle.digest('SHA-256', bytes);
        var hashArr = Array.from(new Uint8Array(digest));
        return hashArr.map(function(b) { return b.toString(16).padStart(2, '0'); }).join('');
      } catch (_) {}
    }

    // FNV-1a 64-bit style fallback for offline / non-secure contexts
    var h1 = 0x811c9dc5;
    var h2 = 0x01000193;
    for (var j = 0; j < bytes.length; j++) {
      h1 ^= bytes[j];
      h1 = Math.imul(h1, 0x01000193) >>> 0;
      h2 ^= (bytes[j] + (j & 0xff));
      h2 = Math.imul(h2, 0x85ebca6b) >>> 0;
    }
    return 'fnv_' + h1.toString(16) + '_' + h2.toString(16) + '_' + bytes.length;
  }

  function normalizeGlobalDocTags(rawTags) {
    if (!Array.isArray(rawTags)) return [];
    var seen = {};
    var out = [];
    for (var i = 0; i < rawTags.length; i++) {
      var t = String(rawTags[i] || '').trim().slice(0, 32);
      if (!t) continue;
      var k = t.toLowerCase();
      if (seen[k]) continue;
      seen[k] = true;
      out.push(t);
      if (out.length >= 20) break;
    }
    return out;
  }

  function normalizeGlobalDocRecord(raw, forcedId) {
    var src = raw && typeof raw === 'object' ? raw : {};
    var content = String(src.content || src.extractedText || '');
    var type = String(src.type || 'txt').toLowerCase();
    var mimeType = String(src.mimeType || 'application/octet-stream').toLowerCase();
    var name = String(src.name || src.originalName || '未命名资料').trim() || '未命名资料';
    var pages = Array.isArray(src.pages) ? src.pages : null;
    var category = String(src.category || classifyFileCategory(type, mimeType)).trim() || '其他';
    var linkedChatIds = Array.isArray(src.sourceChatIds) ? src.sourceChatIds.slice() : [];
    if (src.sourceChatId && linkedChatIds.indexOf(src.sourceChatId) === -1) {
      linkedChatIds.push(src.sourceChatId);
    }
    var inferredSourceType = src.sourceType;
    if (inferredSourceType !== 'manual' && inferredSourceType !== 'chat' && inferredSourceType !== 'project') {
      if (src.sourceProjectId) inferredSourceType = 'project';
      else if (src.sourceChatId || linkedChatIds.length > 0) inferredSourceType = 'chat';
      else inferredSourceType = 'manual';
    }
    var sourceRefs = Array.isArray(src.sourceRefs) ? src.sourceRefs.slice() : [];
    if (sourceRefs.length === 0) {
      sourceRefs.push({
        sourceType: inferredSourceType,
        chatId: String(src.sourceChatId || ''),
        chatTitle: String(src.sourceChatTitle || ''),
        projectId: String(src.sourceProjectId || ''),
        projectName: String(src.sourceProjectName || ''),
        addedAt: Number(src.uploadTime || src.createdAt) || Date.now()
      });
    }
    var parseStatus = src.parseStatus === 'failed'
      ? 'failed'
      : (src.parseStatus === 'unsupported' ? 'unsupported' : 'parsed');

    return {
      id: String(forcedId || src.id || generateGlobalDocId()),
      fileId: String(src.fileId || ''),
      scope: 'global',
      userId: String(src.userId || 'local_user').trim() || 'local_user',
      projectId: '',
      sourceType: inferredSourceType,
      sourceChatId: String(src.sourceChatId || ''),
      sourceChatTitle: String(src.sourceChatTitle || ''),
      sourceProjectId: String(src.sourceProjectId || ''),
      sourceProjectName: String(src.sourceProjectName || ''),
      sourceChatIds: linkedChatIds,
      sourceRefs: sourceRefs,
      contentHash: String(src.contentHash || ''),
      name: name,
      originalName: String(src.originalName || name),
      type: type,
      mimeType: mimeType,
      size: Number(src.size) || 0,
      category: category,
      tags: Array.isArray(src.tags) ? src.tags.slice() : [],
      content: content,
      extractedText: content,
      pageCount: Number(src.pageCount) || (pages ? pages.length : 0),
      pages: pages,
      chunks: Array.isArray(src.chunks) ? src.chunks : (content ? chunkProjectDocumentText(content) : []),
      parseStatus: parseStatus,
      parseError: String(src.parseError || ''),
      uploadTime: Number(src.uploadTime || src.createdAt) || Date.now(),
      createdAt: Number(src.createdAt || src.uploadTime) || Date.now(),
      updatedAt: Number(src.updatedAt) || Date.now()
    };
  }

  async function getFileAsset(fileId) {
    if (!fileId) return null;
    return await dbGetConfig(KEYS.FILE_ASSET_PREFIX + fileId);
  }

  async function saveFileAssetWithDedup(params) {
    var p = params && typeof params === 'object' ? params : {};
    var hashKey = String(p.contentHash || '') + ':' + String(Number(p.size) || 0);
    var hashIndex = await dbGetConfig(KEYS.FILE_ASSET_HASH_INDEX) || {};
    if (p.contentHash && hashIndex[hashKey]) {
      var existingAsset = await getFileAsset(hashIndex[hashKey]);
      if (existingAsset && existingAsset.id) {
        return { asset: existingAsset, deduplicated: true };
      }
    }

    var fileId = generateFileAssetId();
    var asset = {
      id: fileId,
      userId: String(p.userId || 'local_user'),
      originalName: String(p.originalName || '未命名文件'),
      mimeType: String(p.mimeType || 'application/octet-stream'),
      ext: String(p.ext || 'bin'),
      size: Number(p.size) || 0,
      contentHash: String(p.contentHash || ''),
      rawDataUrl: String(p.rawDataUrl || ''),
      createdAt: Date.now()
    };
    await dbPutConfig(KEYS.FILE_ASSET_PREFIX + fileId, asset);
    if (p.contentHash) {
      hashIndex[hashKey] = fileId;
      await dbPutConfig(KEYS.FILE_ASSET_HASH_INDEX, hashIndex);
    }
    return { asset: asset, deduplicated: false };
  }

  async function listGlobalDocuments(options) {
    var opts = options && typeof options === 'object' ? options : {};
    var userId = String(opts.userId || '').trim();
    var typeFilter = String(opts.type || '').toLowerCase().trim();
    var catFilter = String(opts.category || '').trim();
    var sourceFilter = String(opts.sourceType || '').toLowerCase().trim();
    var tagFilter = String(opts.tag || '').trim().toLowerCase();
    var timeRange = String(opts.timeRange || '').trim();
    var q = String(opts.query || '').toLowerCase().trim();
    var sort = String(opts.sort || 'time_desc');
    var nowTs = Date.now();
    var minTimeTs = 0;
    if (timeRange === 'today') {
      var dNow = new Date(nowTs);
      minTimeTs = new Date(dNow.getFullYear(), dNow.getMonth(), dNow.getDate()).getTime();
    } else if (timeRange === '7d') {
      minTimeTs = nowTs - 7 * 24 * 60 * 60 * 1000;
    } else if (timeRange === '30d') {
      minTimeTs = nowTs - 30 * 24 * 60 * 60 * 1000;
    }

    var ids = await dbGetConfig(KEYS.GLOBAL_DOC_IDS);
    if (!Array.isArray(ids)) ids = [];
    var list = [];
    for (var i = 0; i < ids.length; i++) {
      var gid = ids[i];
      var raw = await dbGetConfig(KEYS.GLOBAL_DOC_PREFIX + gid);
      if (raw && typeof raw === 'object') {
        var doc = normalizeGlobalDocRecord(raw, gid);
        if (userId && doc.userId !== userId) continue;
        if (typeFilter) {
          if (typeFilter === 'md') {
            if (doc.type !== 'md' && doc.type !== 'markdown') continue;
          } else if (doc.type !== typeFilter) {
            continue;
          }
        }
        if (catFilter && catFilter !== '全部文件' && doc.category !== catFilter) continue;
        if (sourceFilter) {
          var hasSrcMatch = doc.sourceType === sourceFilter || (Array.isArray(doc.sourceRefs) && doc.sourceRefs.some(function(r) { return r && r.sourceType === sourceFilter; }));
          if (!hasSrcMatch) continue;
        }
        if (tagFilter) {
          var docTags = Array.isArray(doc.tags) ? doc.tags : [];
          var hasTag = docTags.some(function(t) { return String(t || '').toLowerCase() === tagFilter; });
          if (!hasTag) continue;
        }
        if (minTimeTs > 0) {
          var docTs = Number(doc.uploadTime || doc.createdAt || 0);
          if (docTs < minTimeTs) continue;
        }
        if (q && String(doc.name || '').toLowerCase().indexOf(q) === -1) continue;
        list.push(doc);
      }
    }

    list.sort(function(a, b) {
      if (sort === 'time_asc') return (a.createdAt || 0) - (b.createdAt || 0);
      if (sort === 'name_asc') return String(a.name || '').localeCompare(String(b.name || ''), 'zh-CN');
      if (sort === 'size_desc') return (Number(b.size) || 0) - (Number(a.size) || 0);
      return (b.createdAt || b.updatedAt || 0) - (a.createdAt || a.updatedAt || 0);
    });
    return list;
  }

  async function getGlobalDocument(docId) {
    if (!docId) return null;
    var raw = await dbGetConfig(KEYS.GLOBAL_DOC_PREFIX + docId);
    if (!raw || typeof raw !== 'object') return null;
    return normalizeGlobalDocRecord(raw, docId);
  }

  async function saveGlobalDocument(docData) {
    var src = docData && typeof docData === 'object' ? docData : {};
    var rawContent = String(src.content || src.extractedText || '').trim();
    var allowNoText = src.parseStatus === 'failed' || src.parseStatus === 'unsupported';
    if (!rawContent && !allowNoText) {
      throw new Error('文件内容为空，无法保存');
    }
    if (rawContent.length > MAX_PROJECT_DOC_CHARS) {
      throw new Error('文件文本超过单文件上限（' + MAX_PROJECT_DOC_CHARS + ' 字），请拆分后上传');
    }

    var docId = src.id || generateGlobalDocId();
    var now = Date.now();
    var chunks = Array.isArray(src.chunks)
      ? src.chunks
      : (rawContent ? await chunkProjectDocumentTextAsync(rawContent) : []);

    var doc = normalizeGlobalDocRecord({
      id: docId,
      fileId: src.fileId || '',
      scope: 'global',
      userId: src.userId || 'local_user',
      projectId: '',
      sourceType: src.sourceType || '',
      sourceChatId: src.sourceChatId || '',
      sourceChatTitle: src.sourceChatTitle || '',
      sourceProjectId: src.sourceProjectId || '',
      sourceProjectName: src.sourceProjectName || '',
      sourceChatIds: src.sourceChatIds || [],
      sourceRefs: src.sourceRefs || null,
      contentHash: src.contentHash || '',
      name: src.name || '未命名资料',
      originalName: src.originalName || src.name || '未命名资料',
      type: src.type || 'txt',
      mimeType: src.mimeType || 'application/octet-stream',
      size: Number(src.size) || rawContent.length,
      category: src.category,
      tags: src.tags,
      content: rawContent,
      pageCount: src.pageCount,
      pages: src.pages,
      chunks: chunks,
      parseStatus: src.parseStatus || 'parsed',
      parseError: src.parseError || '',
      uploadTime: src.uploadTime || now,
      createdAt: src.createdAt || now,
      updatedAt: now
    }, docId);

    try {
      await dbPutConfig(KEYS.GLOBAL_DOC_PREFIX + docId, doc);
      var ids = await dbGetConfig(KEYS.GLOBAL_DOC_IDS);
      if (!Array.isArray(ids)) ids = [];
      if (ids.indexOf(docId) === -1) {
        ids.unshift(docId);
        await dbPutConfig(KEYS.GLOBAL_DOC_IDS, ids);
      }
    } catch (err) {
      var errMsg = (err && err.message) ? err.message : String(err || '');
      if (/quota|exceeded|storage/i.test(errMsg) || (err && err.name === 'QuotaExceededError')) {
        throw new Error('浏览器本地存储空间不足，请删除部分旧资料或上传更小的文件');
      }
      throw err;
    }
    return doc;
  }

  async function archiveChatFileToGlobalLibrary(file, context) {
    var ctx = context && typeof context === 'object' ? context : {};
    if (!file) throw new Error('无效文件');
    var chatId = String(ctx.chatId || '').trim();
    var projectId = String(ctx.projectId || '').trim();
    var chatTitle = String(ctx.chatTitle || '').trim();
    var projectName = String(ctx.projectName || '').trim();
    if (chatId && !chatTitle && typeof getChat === 'function') {
      try {
        var cObj = await getChat(chatId);
        if (cObj && cObj.title) chatTitle = String(cObj.title);
      } catch (_) {}
    }
    if (projectId && !projectName && typeof getProject === 'function') {
      try {
        var pObj = await getProject(projectId);
        if (pObj && pObj.name) projectName = String(pObj.name);
      } catch (_) {}
    }
    var sourceType = ctx.sourceType === 'manual'
      ? 'manual'
      : (projectId ? 'project' : (chatId ? 'chat' : 'manual'));
    var currentRef = {
      sourceType: sourceType,
      chatId: chatId,
      chatTitle: chatTitle,
      projectId: projectId,
      projectName: projectName,
      addedAt: Date.now()
    };
    var userId = String(ctx.userId || 'local_user').trim() || 'local_user';
    var name = String(file.name || '未命名文件').trim() || '未命名文件';
    var size = Number(file.size) || 0;

    if (size > 15 * 1024 * 1024) {
      throw new Error('文件体积超过 15MB 上限');
    }

    var arrayBuf = null;
    if (typeof file.arrayBuffer === 'function') {
      arrayBuf = await file.arrayBuffer();
    } else if (typeof file.text === 'function') {
      var t = await file.text();
      var enc = [];
      for (var ti = 0; ti < t.length; ti++) enc.push(t.charCodeAt(ti) & 0xff);
      arrayBuf = new Uint8Array(enc).buffer;
    } else {
      arrayBuf = new ArrayBuffer(0);
    }

    var bytes = new Uint8Array(arrayBuf);
    var detected = detectRealFileType(file, bytes.subarray(0, 16));
    var category = classifyFileCategory(detected.ext, detected.mimeType);
    var contentHash = await computeFileHash(bytes);

    // 原始文件编码（<= 2MB 时保留 dataURL 以便预览图片或下载，超大二进制仅保留元数据与哈希避免撑爆 localStorage）
    var rawDataUrl = '';
    if (bytes.length > 0 && bytes.length <= 2 * 1024 * 1024 && typeof global.btoa === 'function') {
      try {
        var bin = '';
        for (var bi = 0; bi < bytes.length; bi += 8192) {
          bin += String.fromCharCode.apply(null, Array.from(bytes.subarray(bi, bi + 8192)));
        }
        rawDataUrl = 'data:' + detected.mimeType + ';base64,' + global.btoa(bin);
      } catch (_) {}
    }

    // 1. 保存统一文件资产（哈希去重，避免重复存储原始内容）
    var assetRes = await saveFileAssetWithDedup({
      userId: userId,
      originalName: name,
      mimeType: detected.mimeType,
      ext: detected.ext,
      size: size,
      contentHash: contentHash,
      rawDataUrl: rawDataUrl
    });

    // 2. 若全局资料库已存在同 fileId 记录，则仅追加来源聊天关联，不重复创建冗余资料
    var existingDocs = await listGlobalDocuments({ userId: userId });
    var dupDoc = existingDocs.find(function(d) { return d && d.fileId === assetRes.asset.id; });
    if (dupDoc) {
      var dupChanged = false;
      if (chatId && dupDoc.sourceChatIds.indexOf(chatId) === -1) {
        dupDoc.sourceChatIds.push(chatId);
        dupChanged = true;
      }
      if (!Array.isArray(dupDoc.sourceRefs)) dupDoc.sourceRefs = [];
      var refExists = dupDoc.sourceRefs.some(function(r) {
        return r && r.sourceType === currentRef.sourceType &&
          String(r.chatId || '') === String(currentRef.chatId || '') &&
          String(r.projectId || '') === String(currentRef.projectId || '');
      });
      if (!refExists) {
        dupDoc.sourceRefs.push(currentRef);
        dupChanged = true;
      }
      if (dupChanged) {
        dupDoc.updatedAt = Date.now();
        await dbPutConfig(KEYS.GLOBAL_DOC_PREFIX + dupDoc.id, dupDoc);
      }
      return { doc: dupDoc, asset: assetRes.asset, deduplicated: true };
    }

    // 3. 解析文本（仅对支持解析的 TXT/MD/PDF/DOCX 调用解析器，不支持的如 .doc/Excel/PPT/图片诚实标记 unsupported）
    var parseStatus = 'unsupported';
    var parseError = '';
    var extractedText = '';
    var pageCount = 0;
    var pages = null;

    var parseableExts = { txt: true, md: true, markdown: true, pdf: true, docx: true };
    if (parseableExts[detected.ext]) {
      var parser = global.AiWorkspaceProjects && typeof global.AiWorkspaceProjects.parseUploadedFile === 'function'
        ? global.AiWorkspaceProjects.parseUploadedFile
        : null;
      if (parser) {
        try {
          var parsed = await parser(file);
          extractedText = String(parsed.content || '');
          pageCount = Number(parsed.pageCount) || 0;
          pages = Array.isArray(parsed.pages) ? parsed.pages : null;
          parseStatus = 'parsed';
        } catch (parseErr) {
          parseStatus = 'failed';
          parseError = (parseErr && parseErr.message) ? parseErr.message : '文件解析失败';
        }
      } else {
        parseStatus = 'failed';
        parseError = '文件解析器未就绪';
      }
    } else {
      parseStatus = 'unsupported';
      parseError = '暂不支持提取 .' + detected.ext + ' 文本内容，已保留原始文件归档';
    }

    var savedDoc = await saveGlobalDocument({
      fileId: assetRes.asset.id,
      userId: userId,
      sourceType: sourceType,
      sourceChatId: chatId,
      sourceChatTitle: chatTitle,
      sourceProjectId: projectId,
      sourceProjectName: projectName,
      sourceChatIds: chatId ? [chatId] : [],
      sourceRefs: [currentRef],
      contentHash: contentHash,
      name: name,
      originalName: name,
      type: detected.ext,
      mimeType: detected.mimeType,
      size: size,
      category: category,
      content: extractedText,
      pageCount: pageCount,
      pages: pages,
      parseStatus: parseStatus,
      parseError: parseError,
      uploadTime: Date.now()
    });

    return { doc: savedDoc, asset: assetRes.asset, deduplicated: false };
  }

  async function unlinkChatFromGlobalDocs(chatId) {
    var cid = String(chatId || '').trim();
    if (!cid) return;
    var docs = await listGlobalDocuments();
    for (var i = 0; i < docs.length; i++) {
      var d = docs[i];
      if (d && Array.isArray(d.sourceChatIds)) {
        var idx = d.sourceChatIds.indexOf(cid);
        var changed = false;
        if (idx !== -1) {
          d.sourceChatIds.splice(idx, 1);
          changed = true;
        }
        if (d.sourceChatId === cid) {
          d.sourceChatId = '';
          changed = true;
        }
        if (changed) {
          await dbPutConfig(KEYS.GLOBAL_DOC_PREFIX + d.id, d);
        }
      }
    }
  }

  async function renameGlobalDocument(docId, newName) {
    var doc = await getGlobalDocument(docId);
    if (!doc) return null;
    var clean = String(newName || '').trim().slice(0, 120);
    if (!clean) throw new Error('文件名不能为空');
    doc.name = clean;
    doc.updatedAt = Date.now();
    await dbPutConfig(KEYS.GLOBAL_DOC_PREFIX + docId, doc);
    return doc;
  }

  async function updateGlobalDocumentMeta(docId, patch) {
    var doc = await getGlobalDocument(docId);
    if (!doc) return null;
    var src = patch && typeof patch === 'object' ? patch : {};
    if (typeof src.category === 'string') doc.category = src.category.trim() || '其他';
    if (Array.isArray(src.tags)) doc.tags = normalizeGlobalDocTags(src.tags);
    doc.updatedAt = Date.now();
    await dbPutConfig(KEYS.GLOBAL_DOC_PREFIX + docId, doc);
    return doc;
  }

  async function deleteGlobalDocument(docId) {
    if (!docId) return false;
    var existing = await getGlobalDocument(docId);
    await dbDeleteConfig(KEYS.GLOBAL_DOC_PREFIX + docId);
    var ids = await dbGetConfig(KEYS.GLOBAL_DOC_IDS);
    if (Array.isArray(ids)) {
      var idx = ids.indexOf(docId);
      if (idx !== -1) {
        ids.splice(idx, 1);
        await dbPutConfig(KEYS.GLOBAL_DOC_IDS, ids);
      }
    }
    if (existing && existing.fileId) {
      await dbDeleteConfig(KEYS.FILE_ASSET_PREFIX + existing.fileId);
      if (existing.contentHash) {
        var hashIndex = await dbGetConfig(KEYS.FILE_ASSET_HASH_INDEX) || {};
        var hashKey = String(existing.contentHash) + ':' + String(Number(existing.size) || 0);
        if (hashIndex[hashKey] === existing.fileId) {
          delete hashIndex[hashKey];
          await dbPutConfig(KEYS.FILE_ASSET_HASH_INDEX, hashIndex);
        }
      }
    }
    return true;
  }

  var DEFAULT_GLOBAL_TAGS = ['学习资料', '开发文档', '工作文件', '个人笔记'];

  function normalizeGlobalTagItem(raw, idx) {
    if (typeof raw === 'string') {
      var sName = raw.trim().slice(0, 32);
      if (!sName) return null;
      return { id: 'gtag_' + (idx || 0) + '_' + sName, name: sName, color: '', createdAt: Date.now() };
    }
    if (!raw || typeof raw !== 'object') return null;
    var name = String(raw.name || '').trim().slice(0, 32);
    if (!name) return null;
    return {
      id: String(raw.id || ('gtag_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6))),
      name: name,
      color: String(raw.color || '').trim(),
      createdAt: Number(raw.createdAt) || Date.now()
    };
  }

  async function listGlobalTags() {
    var raw = await dbGetConfig(KEYS.GLOBAL_TAG_LIST);
    if (raw === null || raw === undefined) {
      var defaults = DEFAULT_GLOBAL_TAGS.map(function(name, i) {
        return { id: 'gtag_default_' + (i + 1), name: name, color: '', createdAt: Date.now() };
      });
      await dbPutConfig(KEYS.GLOBAL_TAG_LIST, defaults);
      return defaults;
    }
    if (!Array.isArray(raw)) return [];
    var seen = {};
    var list = [];
    for (var i = 0; i < raw.length; i++) {
      var item = normalizeGlobalTagItem(raw[i], i);
      if (!item) continue;
      var k = item.name.toLowerCase();
      if (seen[k]) continue;
      seen[k] = true;
      list.push(item);
    }
    return list;
  }

  async function createGlobalTag(name, color) {
    var clean = String(name || '').trim().slice(0, 32);
    if (!clean) throw new Error('标签名称不能为空');
    var list = await listGlobalTags();
    var existing = list.find(function(t) { return t.name.toLowerCase() === clean.toLowerCase(); });
    if (existing) return existing;
    var item = {
      id: 'gtag_' + Date.now() + '_' + Math.random().toString(36).slice(2, 7),
      name: clean,
      color: String(color || '').trim(),
      createdAt: Date.now()
    };
    list.push(item);
    await dbPutConfig(KEYS.GLOBAL_TAG_LIST, list);
    return item;
  }

  async function renameGlobalTag(tagIdOrName, nextName) {
    var targetKey = String(tagIdOrName || '').trim().toLowerCase();
    var cleanNext = String(nextName || '').trim().slice(0, 32);
    if (!targetKey || !cleanNext) throw new Error('标签名称不能为空');
    var list = await listGlobalTags();
    var target = list.find(function(t) {
      return t.id.toLowerCase() === targetKey || t.name.toLowerCase() === targetKey;
    });
    if (!target) return null;
    var conflict = list.find(function(t) {
      return t.id !== target.id && t.name.toLowerCase() === cleanNext.toLowerCase();
    });
    if (conflict) throw new Error('已存在同名标签');
    var oldName = target.name;
    target.name = cleanNext;
    await dbPutConfig(KEYS.GLOBAL_TAG_LIST, list);

    var ids = await dbGetConfig(KEYS.GLOBAL_DOC_IDS);
    if (Array.isArray(ids)) {
      for (var i = 0; i < ids.length; i++) {
        var rawDoc = await dbGetConfig(KEYS.GLOBAL_DOC_PREFIX + ids[i]);
        if (!rawDoc || !Array.isArray(rawDoc.tags)) continue;
        var changed = false;
        var nextTags = rawDoc.tags.map(function(t) {
          if (String(t || '').toLowerCase() === oldName.toLowerCase()) {
            changed = true;
            return cleanNext;
          }
          return t;
        });
        if (changed) {
          rawDoc.tags = normalizeGlobalDocTags(nextTags);
          rawDoc.updatedAt = Date.now();
          await dbPutConfig(KEYS.GLOBAL_DOC_PREFIX + ids[i], rawDoc);
        }
      }
    }
    return target;
  }

  async function deleteGlobalTag(tagIdOrName) {
    var targetKey = String(tagIdOrName || '').trim().toLowerCase();
    if (!targetKey) return false;
    var list = await listGlobalTags();
    var target = list.find(function(t) {
      return t.id.toLowerCase() === targetKey || t.name.toLowerCase() === targetKey;
    });
    var removedName = target ? target.name : String(tagIdOrName || '').trim();
    var nextList = list.filter(function(t) {
      return t.id.toLowerCase() !== targetKey && t.name.toLowerCase() !== targetKey;
    });
    await dbPutConfig(KEYS.GLOBAL_TAG_LIST, nextList);

    // 删除标签时仅从文件元数据移除该标签，绝不删除文件本身
    var ids = await dbGetConfig(KEYS.GLOBAL_DOC_IDS);
    if (Array.isArray(ids)) {
      for (var i = 0; i < ids.length; i++) {
        var rawDoc = await dbGetConfig(KEYS.GLOBAL_DOC_PREFIX + ids[i]);
        if (!rawDoc || !Array.isArray(rawDoc.tags)) continue;
        var filtered = rawDoc.tags.filter(function(t) {
          return String(t || '').toLowerCase() !== removedName.toLowerCase();
        });
        if (filtered.length !== rawDoc.tags.length) {
          rawDoc.tags = filtered;
          rawDoc.updatedAt = Date.now();
          await dbPutConfig(KEYS.GLOBAL_DOC_PREFIX + ids[i], rawDoc);
        }
      }
    }
    return true;
  }

  async function batchUpdateGlobalDocumentTags(docIds, opts) {
    var ids = Array.isArray(docIds) ? docIds : [];
    var o = opts && typeof opts === 'object' ? opts : {};
    var addTags = normalizeGlobalDocTags(o.addTags || []);
    var removeTagsLower = normalizeGlobalDocTags(o.removeTags || []).map(function(t) { return t.toLowerCase(); });
    for (var a = 0; a < addTags.length; a++) {
      await createGlobalTag(addTags[a]);
    }
    var updatedCount = 0;
    for (var i = 0; i < ids.length; i++) {
      var doc = await getGlobalDocument(ids[i]);
      if (!doc) continue;
      var cur = Array.isArray(doc.tags) ? doc.tags.slice() : [];
      if (removeTagsLower.length > 0) {
        cur = cur.filter(function(t) { return removeTagsLower.indexOf(String(t || '').toLowerCase()) === -1; });
      }
      if (addTags.length > 0) {
        cur = cur.concat(addTags);
      }
      doc.tags = normalizeGlobalDocTags(cur);
      doc.updatedAt = Date.now();
      await dbPutConfig(KEYS.GLOBAL_DOC_PREFIX + doc.id, doc);
      updatedCount++;
    }
    return { updatedCount: updatedCount };
  }

  async function batchDeleteGlobalDocuments(docIds) {
    var ids = Array.isArray(docIds) ? docIds : [];
    var deletedIds = [];
    for (var i = 0; i < ids.length; i++) {
      var id = String(ids[i] || '').trim();
      if (!id) continue;
      await deleteGlobalDocument(id);
      deletedIds.push(id);
    }
    return { deletedCount: deletedIds.length, deletedIds: deletedIds };
  }

  function resolveGlobalLibraryAccess(ctx) {
    var c = ctx && typeof ctx === 'object' ? ctx : {};
    var chat = c.chat || null;
    var project = c.project || null;
    if (chat && chat.allowGlobalLibrary === false) return false;
    var pid = String(c.projectId || (chat && chat.projectId) || '').trim();
    if (pid) {
      // 项目聊天默认禁止访问全局资料库，仅当用户明确在项目设置中授权时才允许
      return !!(project && project.id === pid && project.allowGlobalLibrary === true);
    }
    // 普通聊天默认允许访问全局资料库，除非用户单独关闭该聊天的权限
    return true;
  }

  function resolvePdfPageForChunk(doc, chunkText, tokens) {
    if (!doc || doc.type !== 'pdf' || !chunkText) {
      return null;
    }
    var pages = Array.isArray(doc.pages) ? doc.pages : [];
    var qTokens = Array.isArray(tokens) ? tokens : [];
    if (pages.length > 0 && qTokens.length > 0) {
      var bestPage = null;
      var bestScore = 0;
      for (var i = 0; i < pages.length; i++) {
        var p = pages[i];
        var pText = String((p && p.text) || '').toLowerCase();
        if (!pText) continue;
        var pScore = 0;
        for (var t = 0; t < qTokens.length; t++) {
          if (pText.indexOf(qTokens[t]) !== -1) pScore++;
        }
        if (pScore > bestScore) {
          bestScore = pScore;
          bestPage = Number(p.page || p.pageNumber) || (i + 1);
        }
      }
      if (bestPage) return bestPage;
    }
    var probe = String(chunkText || '').replace(/^\[第\s*\d+\s*页\]\s*/, '').trim().slice(0, 36);
    if (probe && pages.length > 0) {
      for (var j = 0; j < pages.length; j++) {
        var pj = pages[j];
        if (pj && pj.text && pj.text.indexOf(probe) !== -1) {
          return Number(pj.page || pj.pageNumber) || (j + 1);
        }
      }
    }
    var m = String(chunkText || '').match(/\[第\s*(\d+)\s*页\]/);
    if (m && Number(m[1]) >= 1) return Number(m[1]);
    return null;
  }

  async function listGlobalDocumentManifest(userId, options) {
    var uid = String(userId || 'local_user').trim() || 'local_user';
    var opts = options && typeof options === 'object' ? options : {};
    var docs = await listGlobalDocuments({
      userId: uid,
      query: opts.fileName || opts.query || '',
      type: opts.fileType || opts.type || '',
      sourceType: opts.sourceType || '',
      category: opts.category || '',
      sort: opts.sort || 'time_desc'
    });
    return docs.map(function(doc) {
      var chunks = Array.isArray(doc.chunks) && doc.chunks.length ? doc.chunks : (doc.content ? chunkProjectDocumentText(doc.content) : []);
      return {
        fileId: doc.id,
        name: doc.name,
        type: doc.type,
        category: doc.category,
        sourceType: doc.sourceType,
        parseStatus: doc.parseStatus,
        parseError: doc.parseError || '',
        totalChunks: chunks.length,
        pageCount: doc.pageCount || 0,
        size: doc.size,
        uploadTime: doc.uploadTime || doc.createdAt
      };
    });
  }

  async function searchGlobalDocuments(userId, query, options) {
    var uid = String(userId || '').trim();
    var q = String(query || '').trim();
    if (!uid || !q) return [];
    var opts = options && typeof options === 'object' ? options : {};
    var maxChunks = Math.max(1, Math.min(6, Number(opts.maxChunks) || 4));
    var maxTotalChars = Math.max(400, Math.min(2200, Number(opts.maxTotalChars) || 1600));
    var fileTypeFilter = String(opts.fileType || '').toLowerCase().trim();
    var fileNameFilter = String(opts.fileName || '').toLowerCase().trim();
    var fileIdFilter = String(opts.fileId || '').trim();

    var docs = await listGlobalDocuments({ userId: uid });
    if (!docs.length) return [];

    var tokens = extractDocQueryTokens(q);
    var qLower = q.toLowerCase();
    var scored = [];

    for (var d = 0; d < docs.length; d++) {
      var doc = docs[d];
      if (!doc || doc.userId !== uid) continue;
      if (fileIdFilter && doc.id !== fileIdFilter) continue;
      if (fileTypeFilter) {
        if (fileTypeFilter === 'md') {
          if (doc.type !== 'md' && doc.type !== 'markdown') continue;
        } else if (doc.type !== fileTypeFilter) {
          continue;
        }
      }
      var nameLower = String(doc.name || '').toLowerCase();
      if (fileNameFilter && nameLower.indexOf(fileNameFilter) === -1) continue;

      // 仅对成功解析文本的文件检索正文；未支持解析的文件不得编造或检索正文
      if (doc.parseStatus !== 'parsed' || !String(doc.content || '').trim()) {
        continue;
      }

      var chunks = Array.isArray(doc.chunks) && doc.chunks.length ? doc.chunks : chunkProjectDocumentText(doc.content);
      var nameBoost = 0;
      for (var nt = 0; nt < tokens.length; nt++) {
        if (nameLower.indexOf(tokens[nt]) !== -1) nameBoost += 2.5;
      }

      for (var c = 0; c < chunks.length; c++) {
        var ch = chunks[c];
        var txt = String(ch && ch.text || '').trim();
        if (!txt) continue;
        var txtLower = txt.toLowerCase();
        var score = nameBoost;
        if (qLower.length >= 2 && txtLower.indexOf(qLower) !== -1) {
          score += 5.0;
        }
        var hitCount = 0;
        for (var t = 0; t < tokens.length; t++) {
          if (txtLower.indexOf(tokens[t]) !== -1) {
            hitCount++;
            score += tokens[t].length >= 3 ? 2.0 : 1.2;
          }
        }
        if (hitCount > 0 || score >= 2.5) {
          var pageNum = resolvePdfPageForChunk(doc, txt, tokens);
          scored.push({
            fileId: doc.id,
            docId: doc.id,
            docName: doc.name,
            docType: doc.type,
            category: doc.category,
            chunkIndex: (typeof ch.index === 'number' ? ch.index : c),
            totalChunks: chunks.length,
            pageNumber: pageNum,
            snippet: txt.slice(0, 560),
            score: score,
            uploadTime: doc.uploadTime || doc.createdAt || 0
          });
        }
      }
    }

    // 内容相关性严格优先，仅在相关性相同时按上传时间辅助排序
    scored.sort(function(a, b) {
      if (Math.abs(b.score - a.score) > 0.01) return b.score - a.score;
      return (b.uploadTime || 0) - (a.uploadTime || 0);
    });

    var picked = [];
    var seenKeys = {};
    var usedChars = 0;
    for (var k = 0; k < scored.length && picked.length < maxChunks; k++) {
      var item = scored[k];
      var dedupKey = item.fileId + ':' + item.chunkIndex;
      if (seenKeys[dedupKey]) continue;
      if (usedChars + item.snippet.length > maxTotalChars && picked.length > 0) break;
      seenKeys[dedupKey] = true;
      picked.push(item);
      usedChars += item.snippet.length;
    }
    return picked;
  }

  async function readGlobalDocumentSegment(userId, fileIdOrName, options) {
    var uid = String(userId || '').trim();
    var target = String(fileIdOrName || '').trim();
    if (!uid || !target) return null;
    var opts = options && typeof options === 'object' ? options : {};
    var docs = await listGlobalDocuments({ userId: uid });
    var targetLower = target.toLowerCase();
    var doc = docs.find(function(d) {
      return d && d.userId === uid && (d.id === target || d.fileId === target || String(d.name || '').toLowerCase() === targetLower);
    });
    if (!doc) {
      doc = docs.find(function(d) {
        return d && d.userId === uid && String(d.name || '').toLowerCase().indexOf(targetLower) !== -1;
      });
    }
    if (!doc) return null;

    if (doc.parseStatus !== 'parsed' || !String(doc.content || '').trim()) {
      return {
        found: false,
        unsupported: true,
        fileId: doc.id,
        docName: doc.name,
        docType: doc.type,
        parseStatus: doc.parseStatus,
        message: doc.parseError || '该格式暂不支持正文解析，仅保留原始文件归档'
      };
    }

    if (opts.query && String(opts.query).trim()) {
      var hits = await searchGlobalDocuments(uid, opts.query, {
        fileId: doc.id,
        maxChunks: Math.max(1, Math.min(4, Number(opts.limit) || 3)),
        maxTotalChars: 1800
      });
      return {
        found: hits.length > 0,
        fileId: doc.id,
        docName: doc.name,
        docType: doc.type,
        totalChunks: Array.isArray(doc.chunks) ? doc.chunks.length : 1,
        pageCount: doc.pageCount || 0,
        hasMore: false,
        nextOffset: null,
        segments: hits.map(function(h) {
          return {
            chunkIndex: h.chunkIndex,
            chunkPosition: h.totalChunks > 1 ? ((h.chunkIndex + 1) + '/' + h.totalChunks) : '全文',
            pageNumber: h.pageNumber || 0,
            text: h.snippet
          };
        })
      };
    }

    var chunks = Array.isArray(doc.chunks) && doc.chunks.length ? doc.chunks : chunkProjectDocumentText(doc.content);
    var total = chunks.length;
    var startIdx = Math.max(0, (Number(opts.offset) || 1) - 1);
    var segCount = Math.max(1, Math.min(3, Number(opts.limit) || 2));
    var endIdx = Math.min(total, startIdx + segCount);
    var segments = [];
    var used = 0;
    for (var i = startIdx; i < endIdx; i++) {
      var txt = String(chunks[i] && chunks[i].text || '').slice(0, 680);
      if (used + txt.length > 1800 && segments.length > 0) break;
      segments.push({
        chunkIndex: i,
        chunkPosition: (i + 1) + '/' + total,
        pageNumber: resolvePdfPageForChunk(doc, txt),
        text: txt
      });
      used += txt.length;
    }
    return {
      found: segments.length > 0,
      fileId: doc.id,
      docName: doc.name,
      docType: doc.type,
      totalChunks: total,
      pageCount: doc.pageCount || 0,
      hasMore: endIdx < total,
      nextOffset: endIdx < total ? (endIdx + 1) : null,
      segments: segments
    };
  }

  // ===== 知屿主体独立预设存储基础（仅数据规范化、内置预设与只读查询，与织梦预设/角色预设/世界书完全独立） =====
  function normalizeZhiyuPromptInjectionPosition(rawPos) {
    var val = String(rawPos == null ? '' : rawPos).trim();
    if (ZHIYU_PROMPT_INJECTION_POSITIONS.indexOf(val) >= 0) {
      return val;
    }
    return DEFAULT_ZHIYU_PROMPT_INJECTION_POSITION;
  }

  function normalizeZhiyuPromptPriority(rawPriority) {
    var val = String(rawPriority == null ? '' : rawPriority).trim();
    if (ZHIYU_PROMPT_PRIORITIES.indexOf(val) >= 0) {
      return val;
    }
    return DEFAULT_ZHIYU_PROMPT_PRIORITY;
  }

  function normalizeZhiyuPromptSimpleConfig(rawSimple) {
    if (!rawSimple || typeof rawSimple !== 'object' || Array.isArray(rawSimple)) {
      return null;
    }
    var normalized = deepClone(rawSimple);
    if (Object.prototype.hasOwnProperty.call(normalized, 'narrativeStyle') && normalized.narrativeStyle != null) {
      normalized.narrativeStyle = String(normalized.narrativeStyle).trim();
    }
    if (Object.prototype.hasOwnProperty.call(normalized, 'storyPacing') && normalized.storyPacing != null) {
      normalized.storyPacing = String(normalized.storyPacing).trim();
    }
    if (Object.prototype.hasOwnProperty.call(normalized, 'interactionStyle') && normalized.interactionStyle != null) {
      normalized.interactionStyle = String(normalized.interactionStyle).trim();
    }
    if (Object.prototype.hasOwnProperty.call(normalized, 'detailLevel') &&
        normalized.detailLevel !== null &&
        normalized.detailLevel !== undefined &&
        normalized.detailLevel !== '') {
      var num = Number(normalized.detailLevel);
      if (Number.isFinite(num)) {
        if (num < ZHIYU_PROMPT_DETAIL_LEVEL_MIN) num = ZHIYU_PROMPT_DETAIL_LEVEL_MIN;
        if (num > ZHIYU_PROMPT_DETAIL_LEVEL_MAX) num = ZHIYU_PROMPT_DETAIL_LEVEL_MAX;
        normalized.detailLevel = Math.round(num);
      }
    }
    return normalized;
  }

  function normalizeZhiyuPromptEntryRecord(rawEntry, fallbackNow) {
    if (!rawEntry || typeof rawEntry !== 'object' || Array.isArray(rawEntry)) return null;
    var id = String(rawEntry.id || '').trim();
    if (!id) return null;
    var title = String(rawEntry.title == null ? '' : rawEntry.title).trim();
    if (!title) title = ZHIYU_PROMPT_DEFAULT_ENTRY_TITLE;
    if (title.length > ZHIYU_PROMPT_ENTRY_TITLE_MAX) {
      title = title.slice(0, ZHIYU_PROMPT_ENTRY_TITLE_MAX);
    }
    var content = typeof rawEntry.content === 'string' ? rawEntry.content : '';
    if (content.length > ZHIYU_PROMPT_ENTRY_CONTENT_MAX) {
      content = content.slice(0, ZHIYU_PROMPT_ENTRY_CONTENT_MAX);
    }
    var now = Number(fallbackNow) || Date.now();
    var createdAt = Number(rawEntry.createdAt) || now;
    var updatedAt = Number(rawEntry.updatedAt) || createdAt;
    return Object.assign({}, deepClone(rawEntry), {
      id: id,
      title: title,
      content: content,
      enabled: rawEntry.enabled === false ? false : true,
      injectionPosition: normalizeZhiyuPromptInjectionPosition(rawEntry.injectionPosition),
      priority: normalizeZhiyuPromptPriority(rawEntry.priority),
      createdAt: createdAt,
      updatedAt: updatedAt
    });
  }

  function getZhiyuPromptModuleEntries(modRecord) {
    if (!modRecord || typeof modRecord !== 'object' || !Array.isArray(modRecord.entries)) {
      return [];
    }
    var now = Number(modRecord.createdAt) || Date.now();
    var list = [];
    var seen = {};
    for (var i = 0; i < modRecord.entries.length; i++) {
      var norm = normalizeZhiyuPromptEntryRecord(modRecord.entries[i], now);
      if (norm && !seen[norm.id]) {
        seen[norm.id] = true;
        list.push(norm);
      }
    }
    return list;
  }

  function normalizeZhiyuPromptModuleRecord(rawMod, fallbackNow) {
    if (!rawMod || typeof rawMod !== 'object' || Array.isArray(rawMod)) return null;
    var id = String(rawMod.id || '').trim();
    if (!id) return null;
    var name = String(rawMod.name == null ? '' : rawMod.name).trim();
    if (!name) return null;
    if (name.length > ZHIYU_PROMPT_MODULE_NAME_MAX) {
      name = name.slice(0, ZHIYU_PROMPT_MODULE_NAME_MAX);
    }
    var description = String(rawMod.description == null ? '' : rawMod.description).trim();
    if (description.length > ZHIYU_PROMPT_MODULE_DESC_MAX) {
      description = description.slice(0, ZHIYU_PROMPT_MODULE_DESC_MAX);
    }
    var now = Number(fallbackNow) || Date.now();
    var createdAt = Number(rawMod.createdAt) || now;
    var updatedAt = Number(rawMod.updatedAt) || createdAt;
    var entries = getZhiyuPromptModuleEntries(rawMod);
    return Object.assign({}, deepClone(rawMod), {
      id: id,
      name: name,
      description: description,
      enabled: rawMod.enabled === true,
      entries: entries,
      injectionPosition: normalizeZhiyuPromptInjectionPosition(rawMod.injectionPosition),
      priority: normalizeZhiyuPromptPriority(rawMod.priority),
      createdAt: createdAt,
      updatedAt: updatedAt
    });
  }

  function normalizeZhiyuPromptAdvancedConfig(rawAdvanced, fallbackNow) {
    if (!rawAdvanced || typeof rawAdvanced !== 'object' || Array.isArray(rawAdvanced)) {
      return null;
    }
    var now = Number(fallbackNow) || Date.now();
    var modules = [];
    if (Array.isArray(rawAdvanced.modules)) {
      var seen = {};
      for (var i = 0; i < rawAdvanced.modules.length; i++) {
        var normMod = normalizeZhiyuPromptModuleRecord(rawAdvanced.modules[i], now);
        if (normMod && !seen[normMod.id]) {
          seen[normMod.id] = true;
          modules.push(normMod);
        }
      }
    }
    return Object.assign({}, deepClone(rawAdvanced), {
      modulesInitialized: rawAdvanced.modulesInitialized === true,
      modules: modules
    });
  }

  function getZhiyuPromptPresetModules(presetRecord) {
    if (!presetRecord || typeof presetRecord !== 'object') return [];
    var adv = normalizeZhiyuPromptAdvancedConfig(presetRecord.advancedConfig, presetRecord.createdAt);
    return adv ? adv.modules : [];
  }

  function getBuiltinZhiyuPromptPreset() {
    return {
      id: BUILTIN_ZHIYU_PROMPT_PRESET_ID,
      userId: '',
      name: '默认知屿预设',
      description: '',
      type: 'builtin',
      isBuiltin: true,
      isActive: true,
      schemaVersion: 1,
      mode: 'simple',
      simpleConfig: null,
      advancedConfig: null,
      createdAt: 0,
      updatedAt: 0
    };
  }

  function normalizeZhiyuPromptPresetRecord(raw, expectedUserId) {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
    var id = String(raw.id || '').trim();
    if (!id || id === BUILTIN_ZHIYU_PROMPT_PRESET_ID) return null;
    var recordUserId = sanitizeUserId(raw.userId);
    if (!recordUserId) return null;
    if (expectedUserId && recordUserId !== expectedUserId) return null;
    var name = String(raw.name == null ? '' : raw.name).trim();
    if (!name) return null;
    if (name.length > ZHIYU_PROMPT_PRESET_NAME_MAX) {
      name = name.slice(0, ZHIYU_PROMPT_PRESET_NAME_MAX);
    }
    var description = String(raw.description == null ? '' : raw.description).trim();
    if (description.length > ZHIYU_PROMPT_PRESET_DESC_MAX) {
      description = description.slice(0, ZHIYU_PROMPT_PRESET_DESC_MAX);
    }
    var now = Date.now();
    var createdAt = Number(raw.createdAt) || now;
    var updatedAt = Number(raw.updatedAt) || createdAt;
    var mode = raw.mode === 'advanced' ? 'advanced' : 'simple';
    return {
      id: id,
      userId: recordUserId,
      name: name,
      description: description,
      type: 'custom',
      isBuiltin: false,
      isActive: false,
      schemaVersion: Number(raw.schemaVersion) || 1,
      mode: mode,
      simpleConfig: normalizeZhiyuPromptSimpleConfig(raw.simpleConfig),
      advancedConfig: normalizeZhiyuPromptAdvancedConfig(raw.advancedConfig, createdAt),
      createdAt: createdAt,
      updatedAt: updatedAt
    };
  }

  async function resolveValidZhiyuPromptPresetForUser(presetId, uid) {
    var pid = String(presetId || '').trim();
    if (!pid || pid === BUILTIN_ZHIYU_PROMPT_PRESET_ID) {
      return getBuiltinZhiyuPromptPreset();
    }
    var raw = await dbGetConfig(KEYS.ZHIYU_PROMPT_PRESET_PREFIX + pid);
    var norm = normalizeZhiyuPromptPresetRecord(raw, uid);
    return norm || null;
  }

  async function getZhiyuActivePromptPresetId(options) {
    var opts = options && typeof options === 'object' ? options : {};
    var uid = getCurrentUserId(opts.userId);
    var rawActiveId = '';
    if (opts.activePresetId) {
      rawActiveId = String(opts.activePresetId).trim();
    } else {
      var stored = await dbGetConfig(KEYS.ZHIYU_ACTIVE_PROMPT_PRESET_ID);
      if (typeof stored === 'string') {
        rawActiveId = stored.trim();
      } else if (stored && typeof stored === 'object' && typeof stored.presetId === 'string') {
        rawActiveId = stored.presetId.trim();
      }
    }
    if (!rawActiveId || rawActiveId === BUILTIN_ZHIYU_PROMPT_PRESET_ID) {
      return BUILTIN_ZHIYU_PROMPT_PRESET_ID;
    }
    var resolved = await resolveValidZhiyuPromptPresetForUser(rawActiveId, uid);
    return resolved ? resolved.id : BUILTIN_ZHIYU_PROMPT_PRESET_ID;
  }

  async function listZhiyuPromptPresets(options) {
    var opts = options && typeof options === 'object' ? options : {};
    var uid = getCurrentUserId(opts.userId);
    var activeId = await getZhiyuActivePromptPresetId({
      userId: uid,
      activePresetId: opts.activePresetId
    });

    var indexKey = KEYS.ZHIYU_PROMPT_PRESET_IDS_PREFIX + uid;
    var ids = await dbGetConfig(indexKey);
    var customList = [];
    if (Array.isArray(ids) && ids.length > 0) {
      var seen = {};
      for (var i = 0; i < ids.length; i++) {
        var pid = String(ids[i] || '').trim();
        if (!pid || pid === BUILTIN_ZHIYU_PROMPT_PRESET_ID || seen[pid]) continue;
        seen[pid] = true;
        var raw = await dbGetConfig(KEYS.ZHIYU_PROMPT_PRESET_PREFIX + pid);
        var norm = normalizeZhiyuPromptPresetRecord(raw, uid);
        if (norm) {
          norm.isActive = (norm.id === activeId);
          customList.push(norm);
        }
      }
      customList.sort(function(a, b) {
        return (Number(b.createdAt) || 0) - (Number(a.createdAt) || 0);
      });
    }

    var builtinItem = getBuiltinZhiyuPromptPreset();
    builtinItem.isActive = (activeId === BUILTIN_ZHIYU_PROMPT_PRESET_ID);
    return [builtinItem].concat(deepClone(customList));
  }

  async function getZhiyuPromptPreset(presetId, options) {
    var opts = options && typeof options === 'object' ? options : {};
    var uid = getCurrentUserId(opts.userId);
    var activeId = await getZhiyuActivePromptPresetId({
      userId: uid,
      activePresetId: opts.activePresetId
    });

    var pid = String(presetId || '').trim();
    if (!pid || pid === BUILTIN_ZHIYU_PROMPT_PRESET_ID) {
      var builtinObj = getBuiltinZhiyuPromptPreset();
      builtinObj.isActive = (activeId === BUILTIN_ZHIYU_PROMPT_PRESET_ID);
      return builtinObj;
    }
    var raw = await dbGetConfig(KEYS.ZHIYU_PROMPT_PRESET_PREFIX + pid);
    var norm = normalizeZhiyuPromptPresetRecord(raw, uid);
    if (!norm) return null;
    norm.isActive = (norm.id === activeId);
    return deepClone(norm);
  }

  async function setZhiyuActivePromptPresetId(presetId, options) {
    var opts = options && typeof options === 'object' ? options : {};
    var uid = getCurrentUserId(opts.userId);
    var targetPid = String(presetId == null ? '' : presetId).trim();
    if (!targetPid) {
      var emptyErr = new Error('未指定要启用的预设');
      emptyErr.code = 'INVALID_PRESET_ID';
      throw emptyErr;
    }

    var targetPreset = null;
    if (targetPid === BUILTIN_ZHIYU_PROMPT_PRESET_ID) {
      targetPreset = getBuiltinZhiyuPromptPreset();
    } else {
      targetPreset = await resolveValidZhiyuPromptPresetForUser(targetPid, uid);
      if (!targetPreset) {
        var notFoundErr = new Error('该预设不存在或无权使用');
        notFoundErr.code = 'PRESET_NOT_FOUND';
        throw notFoundErr;
      }
    }

    await dbPutConfig(KEYS.ZHIYU_ACTIVE_PROMPT_PRESET_ID, targetPreset.id);

    var activePresetCopy = deepClone(targetPreset);
    activePresetCopy.isActive = true;
    return {
      activePresetId: activePresetCopy.id,
      preset: activePresetCopy
    };
  }

  function generateZhiyuPromptPresetId() {
    return 'zhiyu_preset_' + Date.now() + '_' + Math.random().toString(36).slice(2, 8);
  }

  function validateZhiyuPromptPresetBasicInfo(input) {
    var src = input && typeof input === 'object' ? input : {};
    var name = String(src.name == null ? '' : src.name).trim();
    if (!name) {
      var emptyErr = new Error('请输入预设名称');
      emptyErr.code = 'EMPTY_NAME';
      throw emptyErr;
    }
    if (name.length > ZHIYU_PROMPT_PRESET_NAME_MAX) {
      var nameLongErr = new Error('预设名称最多 ' + ZHIYU_PROMPT_PRESET_NAME_MAX + ' 个字符');
      nameLongErr.code = 'NAME_TOO_LONG';
      throw nameLongErr;
    }
    var description = String(src.description == null ? '' : src.description).trim();
    if (description.length > ZHIYU_PROMPT_PRESET_DESC_MAX) {
      var descLongErr = new Error('预设简介最多 ' + ZHIYU_PROMPT_PRESET_DESC_MAX + ' 个字符');
      descLongErr.code = 'DESC_TOO_LONG';
      throw descLongErr;
    }
    return {
      name: name,
      description: description
    };
  }

  async function createZhiyuPromptPreset(input, options) {
    var src = input && typeof input === 'object' ? input : {};
    var opts = options && typeof options === 'object' ? options : {};
    var uid = getCurrentUserId(opts.userId || src.userId);
    var validated = validateZhiyuPromptPresetBasicInfo(src);

    var indexKey = KEYS.ZHIYU_PROMPT_PRESET_IDS_PREFIX + uid;
    var existingIds = await dbGetConfig(indexKey);
    var cleanExistingIds = Array.isArray(existingIds)
      ? existingIds.filter(function(item) {
          var clean = String(item || '').trim();
          return clean && clean !== BUILTIN_ZHIYU_PROMPT_PRESET_ID;
        }).map(function(item) {
          return String(item).trim();
        })
      : [];

    var presetId = generateZhiyuPromptPresetId();
    var attempts = 0;
    while (
      presetId === BUILTIN_ZHIYU_PROMPT_PRESET_ID ||
      cleanExistingIds.indexOf(presetId) >= 0 ||
      (await dbGetConfig(KEYS.ZHIYU_PROMPT_PRESET_PREFIX + presetId))
    ) {
      attempts += 1;
      if (attempts > 12) {
        var idErr = new Error('无法生成唯一预设 ID，请重试');
        idErr.code = 'ID_COLLISION';
        throw idErr;
      }
      presetId = generateZhiyuPromptPresetId();
    }

    var now = Date.now();
    var record = {
      id: presetId,
      userId: uid,
      name: validated.name,
      description: validated.description,
      type: 'custom',
      isBuiltin: false,
      isActive: false,
      schemaVersion: 1,
      mode: 'simple',
      simpleConfig: null,
      advancedConfig: null,
      createdAt: now,
      updatedAt: now
    };

    var recordKey = KEYS.ZHIYU_PROMPT_PRESET_PREFIX + presetId;
    var nextIds = [presetId].concat(cleanExistingIds.filter(function(item) {
      return item !== presetId;
    }));

    // 先写预设记录，再更新 ID 索引，避免索引指向不存在的记录；若索引写入失败则补偿删除已写入记录，避免留下孤立数据
    await dbPutConfig(recordKey, record);
    try {
      await dbPutConfig(indexKey, nextIds);
    } catch (indexErr) {
      try {
        await dbDeleteConfig(recordKey);
      } catch (rollbackErr) {
        console.warn('[ZhiyuPreset] rollback orphan record failed:', recordKey, rollbackErr);
      }
      throw indexErr;
    }

    return deepClone(record);
  }

  async function updateZhiyuPromptPresetBasicInfo(presetId, patch, options) {
    var pid = String(presetId == null ? '' : presetId).trim();
    if (!pid || pid === BUILTIN_ZHIYU_PROMPT_PRESET_ID) {
      var builtinErr = new Error('内置默认预设不支持编辑');
      builtinErr.code = 'BUILTIN_READONLY';
      throw builtinErr;
    }
    var opts = options && typeof options === 'object' ? options : {};
    var uid = getCurrentUserId(opts.userId);
    var validated = validateZhiyuPromptPresetBasicInfo(patch);

    var storageKey = KEYS.ZHIYU_PROMPT_PRESET_PREFIX + pid;
    var existingRaw = await dbGetConfig(storageKey);
    if (!existingRaw || typeof existingRaw !== 'object' || Array.isArray(existingRaw)) {
      var missingErr = new Error('未找到对应的自定义预设');
      missingErr.code = 'NOT_FOUND';
      throw missingErr;
    }
    if (existingRaw.type === 'builtin' || existingRaw.isBuiltin === true || existingRaw.id === BUILTIN_ZHIYU_PROMPT_PRESET_ID) {
      var readonlyErr = new Error('内置默认预设不支持编辑');
      readonlyErr.code = 'BUILTIN_READONLY';
      throw readonlyErr;
    }
    var ownerUid = sanitizeUserId(existingRaw.userId);
    if (!ownerUid || ownerUid !== uid) {
      var forbiddenErr = new Error('无权编辑其他用户的预设');
      forbiddenErr.code = 'FORBIDDEN';
      throw forbiddenErr;
    }

    var existingCreatedAt = Number(existingRaw.createdAt) || Date.now();
    var nextUpdatedAt = Math.max(Date.now(), existingCreatedAt);
    // 严格只更新 name、description、updatedAt，其余字段（id/type/mode/simpleConfig/advancedConfig/isActive 等）原样保留
    var updatedRecord = Object.assign({}, deepClone(existingRaw), {
      name: validated.name,
      description: validated.description,
      updatedAt: nextUpdatedAt
    });

    await dbPutConfig(storageKey, updatedRecord);
    return deepClone(updatedRecord);
  }

  // ===== 知屿主体独立预设编辑器存储接口（复用织梦校验与规范化逻辑，严格隔离在 aiw_zhiyu_prompt_preset:*） =====
  function getZhiyuPresetNarrativeStyle(presetRecord) {
    return getDreamPresetNarrativeStyle(presetRecord);
  }

  function getZhiyuPresetStoryPacing(presetRecord) {
    return getDreamPresetStoryPacing(presetRecord);
  }

  function getZhiyuPresetDetailLevel(presetRecord) {
    return getDreamPresetDetailLevel(presetRecord);
  }

  function getZhiyuPresetInteractionStyle(presetRecord) {
    return getDreamPresetInteractionStyle(presetRecord);
  }

  function getZhiyuPromptModuleInjectionPosition(modRecord) {
    if (!modRecord || typeof modRecord !== 'object') {
      return DEFAULT_ZHIYU_PROMPT_INJECTION_POSITION;
    }
    return normalizeZhiyuPromptInjectionPosition(modRecord.injectionPosition);
  }

  function getZhiyuPromptModulePriority(modRecord) {
    if (!modRecord || typeof modRecord !== 'object') {
      return DEFAULT_ZHIYU_PROMPT_PRIORITY;
    }
    return normalizeZhiyuPromptPriority(modRecord.priority);
  }

  function getZhiyuPromptEntryInjectionPosition(entryRecord) {
    if (!entryRecord || typeof entryRecord !== 'object') {
      return DEFAULT_ZHIYU_PROMPT_INJECTION_POSITION;
    }
    return normalizeZhiyuPromptInjectionPosition(entryRecord.injectionPosition);
  }

  function getZhiyuPromptEntryPriority(entryRecord) {
    if (!entryRecord || typeof entryRecord !== 'object') {
      return DEFAULT_ZHIYU_PROMPT_PRIORITY;
    }
    return normalizeZhiyuPromptPriority(entryRecord.priority);
  }

  function isZhiyuPromptEntryEnabled(entryRecord) {
    return isDreamPromptEntryEnabled(entryRecord);
  }

  function isZhiyuPromptEntryEffective(modRecord, entryRecord) {
    return isDreamPromptEntryEffective(modRecord, entryRecord);
  }

  function getEffectiveZhiyuPromptEntries(presetRecord) {
    var mods = getZhiyuPromptPresetModules(presetRecord);
    var result = [];
    for (var i = 0; i < mods.length; i++) {
      var mod = mods[i];
      if (!mod || mod.enabled !== true) continue;
      var entries = getZhiyuPromptModuleEntries(mod);
      for (var j = 0; j < entries.length; j++) {
        if (isZhiyuPromptEntryEffective(mod, entries[j])) {
          result.push({
            moduleId: mod.id,
            moduleName: mod.name,
            entry: deepClone(entries[j])
          });
        }
      }
    }
    return result;
  }

  function validateZhiyuPromptModuleInput(input) {
    return validateDreamPromptModuleInput(input);
  }

  function validateZhiyuPromptEntryInput(input) {
    return validateDreamPromptEntryInput(input);
  }

  function buildDuplicateZhiyuPromptEntryTitle(originalTitle, existingTitles) {
    return buildDuplicateDreamPromptEntryTitle(originalTitle, existingTitles);
  }

  function generateZhiyuPromptModuleId(templateKey) {
    var prefix = templateKey ? ('zhiyu_mod_' + String(templateKey).replace(/[^a-zA-Z0-9_]/g, '') + '_') : 'zhiyu_mod_';
    return prefix + Date.now() + '_' + Math.random().toString(36).slice(2, 7);
  }

  function generateZhiyuPromptEntryId() {
    return 'zhiyu_entry_' + Date.now() + '_' + Math.random().toString(36).slice(2, 7);
  }

  function createInitialZhiyuPromptModules() {
    var now = Date.now();
    return INITIAL_DREAM_PROMPT_MODULE_TEMPLATES.map(function(tpl, idx) {
      var ts = now + idx;
      return {
        id: generateZhiyuPromptModuleId(tpl.templateKey),
        templateKey: tpl.templateKey,
        isInitialTemplate: true,
        name: tpl.name,
        description: tpl.description,
        enabled: tpl.enabled === true,
        content: '',
        entries: [],
        legacyContentMigrated: true,
        entryConfigMigrated: true,
        injectionPosition: DEFAULT_ZHIYU_PROMPT_INJECTION_POSITION,
        priority: DEFAULT_ZHIYU_PROMPT_PRIORITY,
        createdAt: ts,
        updatedAt: ts
      };
    });
  }

  async function loadEditableZhiyuPromptPreset(presetId, options, readonlyMessage) {
    var pid = String(presetId == null ? '' : presetId).trim();
    var roMsg = readonlyMessage || '内置默认预设不支持编辑';
    if (!pid || pid === BUILTIN_ZHIYU_PROMPT_PRESET_ID) {
      var builtinErr = new Error(roMsg);
      builtinErr.code = 'BUILTIN_READONLY';
      throw builtinErr;
    }
    var opts = options && typeof options === 'object' ? options : {};
    var uid = getCurrentUserId(opts.userId);
    var storageKey = KEYS.ZHIYU_PROMPT_PRESET_PREFIX + pid;
    var existingRaw = await dbGetConfig(storageKey);
    if (!existingRaw || typeof existingRaw !== 'object' || Array.isArray(existingRaw)) {
      var missingErr = new Error('未找到对应的自定义预设');
      missingErr.code = 'NOT_FOUND';
      throw missingErr;
    }
    if (existingRaw.type === 'builtin' || existingRaw.isBuiltin === true || existingRaw.id === BUILTIN_ZHIYU_PROMPT_PRESET_ID) {
      var readonlyErr = new Error(roMsg);
      readonlyErr.code = 'BUILTIN_READONLY';
      throw readonlyErr;
    }
    var ownerUid = sanitizeUserId(existingRaw.userId);
    if (!ownerUid || ownerUid !== uid) {
      var forbiddenErr = new Error('无权编辑其他用户的预设');
      forbiddenErr.code = 'FORBIDDEN';
      throw forbiddenErr;
    }
    return {
      pid: pid,
      uid: uid,
      ownerUid: ownerUid,
      storageKey: storageKey,
      existingRaw: existingRaw
    };
  }

  async function updateZhiyuPromptPresetSimpleSettings(presetId, simplePatch, options) {
    var pidCheck = String(presetId == null ? '' : presetId).trim();
    if (!pidCheck || pidCheck === BUILTIN_ZHIYU_PROMPT_PRESET_ID) {
      var builtinErr = new Error('内置默认预设不支持编辑');
      builtinErr.code = 'BUILTIN_READONLY';
      throw builtinErr;
    }
    var patchSrc = simplePatch && typeof simplePatch === 'object' ? simplePatch : {};
    var validatedPatch = {};
    if (Object.prototype.hasOwnProperty.call(patchSrc, 'narrativeStyle')) {
      validatedPatch.narrativeStyle = validateDreamNarrativeStyle(patchSrc.narrativeStyle);
    }
    if (Object.prototype.hasOwnProperty.call(patchSrc, 'storyPacing')) {
      validatedPatch.storyPacing = validateDreamStoryPacing(patchSrc.storyPacing);
    }
    if (Object.prototype.hasOwnProperty.call(patchSrc, 'detailLevel')) {
      validatedPatch.detailLevel = validateDreamDetailLevel(patchSrc.detailLevel);
    }
    if (Object.prototype.hasOwnProperty.call(patchSrc, 'interactionStyle')) {
      validatedPatch.interactionStyle = validateDreamInteractionStyle(patchSrc.interactionStyle);
    }

    var ctx = await loadEditableZhiyuPromptPreset(pidCheck, options, '内置默认预设不支持编辑');
    var existingRaw = ctx.existingRaw;
    var existingCreatedAt = Number(existingRaw.createdAt) || Date.now();
    var nextUpdatedAt = Math.max(Date.now(), existingCreatedAt);
    var existingSimpleConfig = existingRaw.simpleConfig && typeof existingRaw.simpleConfig === 'object' && !Array.isArray(existingRaw.simpleConfig)
      ? deepClone(existingRaw.simpleConfig)
      : {};
    var nextSimpleConfig = Object.assign({}, existingSimpleConfig, validatedPatch);

    var updatedRecord = Object.assign({}, deepClone(existingRaw), {
      id: String(existingRaw.id || ctx.pid),
      userId: ctx.ownerUid,
      type: 'custom',
      isBuiltin: false,
      createdAt: existingCreatedAt,
      simpleConfig: nextSimpleConfig,
      updatedAt: nextUpdatedAt
    });

    await dbPutConfig(ctx.storageKey, updatedRecord);
    return deepClone(updatedRecord);
  }

  async function updateZhiyuPromptPresetNarrativeStyle(presetId, narrativeStyle, options) {
    return updateZhiyuPromptPresetSimpleSettings(presetId, { narrativeStyle: narrativeStyle }, options);
  }

  async function updateZhiyuPromptPresetStoryPacing(presetId, storyPacing, options) {
    return updateZhiyuPromptPresetSimpleSettings(presetId, { storyPacing: storyPacing }, options);
  }

  async function updateZhiyuPromptPresetDetailLevel(presetId, detailLevel, options) {
    return updateZhiyuPromptPresetSimpleSettings(presetId, { detailLevel: detailLevel }, options);
  }

  async function updateZhiyuPromptPresetInteractionStyle(presetId, interactionStyle, options) {
    return updateZhiyuPromptPresetSimpleSettings(presetId, { interactionStyle: interactionStyle }, options);
  }

  async function ensureZhiyuPromptPresetAdvancedModules(presetId, options) {
    var ctx = await loadEditableZhiyuPromptPreset(presetId, options, '内置默认预设不支持编辑');
    var existingRaw = ctx.existingRaw;
    var existingAdv = existingRaw.advancedConfig && typeof existingRaw.advancedConfig === 'object' && !Array.isArray(existingRaw.advancedConfig)
      ? deepClone(existingRaw.advancedConfig)
      : null;
    if (existingAdv && existingAdv.modulesInitialized === true && Array.isArray(existingAdv.modules)) {
      var existingModules = getZhiyuPromptPresetModules(existingRaw);
      return {
        initialized: false,
        preset: deepClone(existingRaw),
        modules: deepClone(existingModules)
      };
    }

    var existingCreatedAt = Number(existingRaw.createdAt) || Date.now();
    var nextUpdatedAt = Math.max(Date.now(), existingCreatedAt);
    var initialModules = createInitialZhiyuPromptModules();
    var nextAdvancedConfig = Object.assign({}, existingAdv || {}, {
      modulesInitialized: true,
      modules: initialModules
    });

    var updatedRecord = Object.assign({}, deepClone(existingRaw), {
      id: String(existingRaw.id || ctx.pid),
      userId: ctx.ownerUid,
      type: 'custom',
      isBuiltin: false,
      createdAt: existingCreatedAt,
      advancedConfig: nextAdvancedConfig,
      updatedAt: nextUpdatedAt
    });

    await dbPutConfig(ctx.storageKey, updatedRecord);
    return {
      initialized: true,
      preset: deepClone(updatedRecord),
      modules: deepClone(initialModules)
    };
  }

  async function setZhiyuPromptPresetModuleEnabled(presetId, moduleId, enabled, options) {
    var pidCheck = String(presetId == null ? '' : presetId).trim();
    if (!pidCheck || pidCheck === BUILTIN_ZHIYU_PROMPT_PRESET_ID) {
      var builtinErr = new Error('内置默认预设不支持编辑');
      builtinErr.code = 'BUILTIN_READONLY';
      throw builtinErr;
    }
    var mid = String(moduleId == null ? '' : moduleId).trim();
    if (!mid) {
      var idErr = new Error('未找到对应的提示词模块');
      idErr.code = 'MODULE_NOT_FOUND';
      throw idErr;
    }
    var ctx = await loadEditableZhiyuPromptPreset(pidCheck, options, '内置默认预设不支持编辑');
    var existingRaw = ctx.existingRaw;
    var existingAdv = existingRaw.advancedConfig && typeof existingRaw.advancedConfig === 'object' && !Array.isArray(existingRaw.advancedConfig)
      ? deepClone(existingRaw.advancedConfig)
      : {};
    var currentModules = Array.isArray(existingAdv.modules)
      ? getZhiyuPromptPresetModules(existingRaw)
      : createInitialZhiyuPromptModules();

    var now = Date.now();
    var targetModule = null;
    var nextModules = currentModules.map(function(mod) {
      if (mod.id === mid) {
        var nextMod = Object.assign({}, deepClone(mod), {
          enabled: !!enabled,
          updatedAt: now
        });
        targetModule = nextMod;
        return nextMod;
      }
      return mod;
    });

    if (!targetModule) {
      var notFoundModErr = new Error('未找到对应的提示词模块');
      notFoundModErr.code = 'MODULE_NOT_FOUND';
      throw notFoundModErr;
    }

    var existingCreatedAt = Number(existingRaw.createdAt) || now;
    var nextUpdatedAt = Math.max(now, existingCreatedAt);
    var nextAdvancedConfig = Object.assign({}, existingAdv, {
      modulesInitialized: true,
      modules: nextModules
    });

    var updatedRecord = Object.assign({}, deepClone(existingRaw), {
      id: String(existingRaw.id || ctx.pid),
      userId: ctx.ownerUid,
      type: 'custom',
      isBuiltin: false,
      createdAt: existingCreatedAt,
      advancedConfig: nextAdvancedConfig,
      updatedAt: nextUpdatedAt
    });

    await dbPutConfig(ctx.storageKey, updatedRecord);
    return {
      preset: deepClone(updatedRecord),
      module: deepClone(targetModule),
      modules: deepClone(nextModules)
    };
  }

  async function createZhiyuPromptPresetModule(presetId, input, options) {
    var pidCheck = String(presetId == null ? '' : presetId).trim();
    if (!pidCheck || pidCheck === BUILTIN_ZHIYU_PROMPT_PRESET_ID) {
      var builtinErr = new Error('内置默认预设不支持编辑');
      builtinErr.code = 'BUILTIN_READONLY';
      throw builtinErr;
    }
    var validated = validateZhiyuPromptModuleInput(input);
    var ctx = await loadEditableZhiyuPromptPreset(pidCheck, options, '内置默认预设不支持编辑');
    var existingRaw = ctx.existingRaw;
    var existingAdv = existingRaw.advancedConfig && typeof existingRaw.advancedConfig === 'object' && !Array.isArray(existingRaw.advancedConfig)
      ? deepClone(existingRaw.advancedConfig)
      : {};
    var currentModules = (existingAdv.modulesInitialized === true && Array.isArray(existingAdv.modules))
      ? getZhiyuPromptPresetModules(existingRaw)
      : createInitialZhiyuPromptModules();

    var existingIdSet = {};
    for (var i = 0; i < currentModules.length; i++) {
      existingIdSet[currentModules[i].id] = true;
    }
    var newModId = generateZhiyuPromptModuleId('custom');
    while (existingIdSet[newModId]) {
      newModId = generateZhiyuPromptModuleId('custom');
    }

    var now = Date.now();
    var initialEntries = validated.content.trim()
      ? [{
          id: generateZhiyuPromptEntryId(),
          title: validated.name.slice(0, ZHIYU_PROMPT_ENTRY_TITLE_MAX),
          content: validated.content,
          enabled: true,
          injectionPosition: DEFAULT_ZHIYU_PROMPT_INJECTION_POSITION,
          priority: DEFAULT_ZHIYU_PROMPT_PRIORITY,
          createdAt: now,
          updatedAt: now
        }]
      : [];
    var newModule = {
      id: newModId,
      isInitialTemplate: false,
      name: validated.name,
      description: validated.description,
      content: validated.content,
      entries: initialEntries,
      legacyContentMigrated: true,
      entryConfigMigrated: true,
      enabled: true,
      injectionPosition: DEFAULT_ZHIYU_PROMPT_INJECTION_POSITION,
      priority: DEFAULT_ZHIYU_PROMPT_PRIORITY,
      createdAt: now,
      updatedAt: now
    };
    var nextModules = currentModules.concat([newModule]);

    var existingCreatedAt = Number(existingRaw.createdAt) || now;
    var nextUpdatedAt = Math.max(now, existingCreatedAt);
    var nextAdvancedConfig = Object.assign({}, existingAdv, {
      modulesInitialized: true,
      modules: nextModules
    });

    var updatedRecord = Object.assign({}, deepClone(existingRaw), {
      id: String(existingRaw.id || ctx.pid),
      userId: ctx.ownerUid,
      type: 'custom',
      isBuiltin: false,
      createdAt: existingCreatedAt,
      advancedConfig: nextAdvancedConfig,
      updatedAt: nextUpdatedAt
    });

    await dbPutConfig(ctx.storageKey, updatedRecord);
    return {
      preset: deepClone(updatedRecord),
      module: deepClone(newModule),
      modules: deepClone(nextModules)
    };
  }

  async function updateZhiyuPromptPresetModule(presetId, moduleId, patch, options) {
    var pidCheck = String(presetId == null ? '' : presetId).trim();
    if (!pidCheck || pidCheck === BUILTIN_ZHIYU_PROMPT_PRESET_ID) {
      var builtinErr = new Error('内置默认预设不支持编辑');
      builtinErr.code = 'BUILTIN_READONLY';
      throw builtinErr;
    }
    var mid = String(moduleId == null ? '' : moduleId).trim();
    if (!mid) {
      var idErr = new Error('未找到对应的提示词模块');
      idErr.code = 'MODULE_NOT_FOUND';
      throw idErr;
    }
    var validated = validateZhiyuPromptModuleInput(patch);
    var ctx = await loadEditableZhiyuPromptPreset(pidCheck, options, '内置默认预设不支持编辑');
    var existingRaw = ctx.existingRaw;
    var existingAdv = existingRaw.advancedConfig && typeof existingRaw.advancedConfig === 'object' && !Array.isArray(existingRaw.advancedConfig)
      ? deepClone(existingRaw.advancedConfig)
      : {};
    var currentModules = Array.isArray(existingAdv.modules)
      ? getZhiyuPromptPresetModules(existingRaw)
      : [];

    var now = Date.now();
    var targetModule = null;
    var nextModules = currentModules.map(function(mod) {
      if (mod.id === mid) {
        var modCreatedAt = Number(mod.createdAt) || now;
        var nextMod = Object.assign({}, deepClone(mod), {
          id: mod.id,
          createdAt: modCreatedAt,
          enabled: mod.enabled === true,
          name: validated.name,
          description: validated.description,
          content: validated.content,
          updatedAt: Math.max(now, modCreatedAt)
        });
        targetModule = nextMod;
        return nextMod;
      }
      return mod;
    });

    if (!targetModule) {
      var notFoundModErr = new Error('未找到对应的提示词模块');
      notFoundModErr.code = 'MODULE_NOT_FOUND';
      throw notFoundModErr;
    }

    var existingCreatedAt = Number(existingRaw.createdAt) || now;
    var nextUpdatedAt = Math.max(now, existingCreatedAt);
    var nextAdvancedConfig = Object.assign({}, existingAdv, {
      modulesInitialized: true,
      modules: nextModules
    });

    var updatedRecord = Object.assign({}, deepClone(existingRaw), {
      id: String(existingRaw.id || ctx.pid),
      userId: ctx.ownerUid,
      type: 'custom',
      isBuiltin: false,
      createdAt: existingCreatedAt,
      advancedConfig: nextAdvancedConfig,
      updatedAt: nextUpdatedAt
    });

    await dbPutConfig(ctx.storageKey, updatedRecord);
    return {
      preset: deepClone(updatedRecord),
      module: deepClone(targetModule),
      modules: deepClone(nextModules)
    };
  }

  async function reorderZhiyuPromptPresetModules(presetId, orderedModuleIds, options) {
    var pidCheck = String(presetId == null ? '' : presetId).trim();
    if (!pidCheck || pidCheck === BUILTIN_ZHIYU_PROMPT_PRESET_ID) {
      var builtinErr = new Error('内置默认预设不支持调整顺序');
      builtinErr.code = 'BUILTIN_READONLY';
      throw builtinErr;
    }
    if (!Array.isArray(orderedModuleIds) || orderedModuleIds.length === 0) {
      var invalidErr = new Error('模块排序数据无效');
      invalidErr.code = 'INVALID_MODULE_ORDER';
      throw invalidErr;
    }
    var ctx = await loadEditableZhiyuPromptPreset(pidCheck, options, '内置默认预设不支持调整顺序');
    var existingRaw = ctx.existingRaw;
    var existingAdv = existingRaw.advancedConfig && typeof existingRaw.advancedConfig === 'object' && !Array.isArray(existingRaw.advancedConfig)
      ? deepClone(existingRaw.advancedConfig)
      : {};
    var currentModules = Array.isArray(existingAdv.modules)
      ? getZhiyuPromptPresetModules(existingRaw)
      : [];
    if (currentModules.length === 0) {
      var emptyErr = new Error('当前预设暂无可排序的提示词模块');
      emptyErr.code = 'MODULE_NOT_FOUND';
      throw emptyErr;
    }

    var moduleMap = {};
    for (var i = 0; i < currentModules.length; i++) {
      moduleMap[currentModules[i].id] = deepClone(currentModules[i]);
    }

    var nextModules = [];
    var seenIds = {};
    for (var j = 0; j < orderedModuleIds.length; j++) {
      var mid = String(orderedModuleIds[j] || '').trim();
      if (!mid || !moduleMap[mid]) {
        var notFoundErr = new Error('未找到对应的提示词模块');
        notFoundErr.code = 'MODULE_NOT_FOUND';
        throw notFoundErr;
      }
      if (!seenIds[mid]) {
        seenIds[mid] = true;
        nextModules.push(moduleMap[mid]);
      }
    }
    for (var k = 0; k < currentModules.length; k++) {
      var restMod = currentModules[k];
      if (!seenIds[restMod.id]) {
        seenIds[restMod.id] = true;
        nextModules.push(deepClone(restMod));
      }
    }

    var now = Date.now();
    var existingCreatedAt = Number(existingRaw.createdAt) || now;
    var nextUpdatedAt = Math.max(now, existingCreatedAt);
    var nextAdvancedConfig = Object.assign({}, existingAdv, {
      modulesInitialized: true,
      modules: nextModules
    });

    var updatedRecord = Object.assign({}, deepClone(existingRaw), {
      id: String(existingRaw.id || ctx.pid),
      userId: ctx.ownerUid,
      type: 'custom',
      isBuiltin: false,
      createdAt: existingCreatedAt,
      advancedConfig: nextAdvancedConfig,
      updatedAt: nextUpdatedAt
    });

    await dbPutConfig(ctx.storageKey, updatedRecord);
    return {
      preset: deepClone(updatedRecord),
      modules: deepClone(nextModules)
    };
  }

  async function updateZhiyuPromptPresetModuleInjectionPosition(presetId, moduleId, injectionPosition, options) {
    var pidCheck = String(presetId == null ? '' : presetId).trim();
    if (!pidCheck || pidCheck === BUILTIN_ZHIYU_PROMPT_PRESET_ID) {
      var builtinErr = new Error('内置默认预设不支持修改注入位置');
      builtinErr.code = 'BUILTIN_READONLY';
      throw builtinErr;
    }
    var mid = String(moduleId == null ? '' : moduleId).trim();
    if (!mid) {
      var idErr = new Error('未找到对应的提示词模块');
      idErr.code = 'MODULE_NOT_FOUND';
      throw idErr;
    }
    var pos = String(injectionPosition == null ? '' : injectionPosition).trim();
    if (ZHIYU_PROMPT_INJECTION_POSITIONS.indexOf(pos) < 0) {
      var posErr = new Error('注入位置选项无效');
      posErr.code = 'INVALID_INJECTION_POSITION';
      throw posErr;
    }
    var ctx = await loadEditableZhiyuPromptPreset(pidCheck, options, '内置默认预设不支持修改注入位置');
    var existingRaw = ctx.existingRaw;
    var existingAdv = existingRaw.advancedConfig && typeof existingRaw.advancedConfig === 'object' && !Array.isArray(existingRaw.advancedConfig)
      ? deepClone(existingRaw.advancedConfig)
      : {};
    var currentModules = Array.isArray(existingAdv.modules)
      ? getZhiyuPromptPresetModules(existingRaw)
      : [];

    var now = Date.now();
    var targetModule = null;
    var nextModules = currentModules.map(function(mod) {
      if (mod.id === mid) {
        var modCreatedAt = Number(mod.createdAt) || now;
        var nextMod = Object.assign({}, deepClone(mod), {
          id: mod.id,
          createdAt: modCreatedAt,
          enabled: mod.enabled === true,
          injectionPosition: pos,
          updatedAt: Math.max(now, modCreatedAt)
        });
        targetModule = nextMod;
        return nextMod;
      }
      return mod;
    });

    if (!targetModule) {
      var notFoundModErr = new Error('未找到对应的提示词模块');
      notFoundModErr.code = 'MODULE_NOT_FOUND';
      throw notFoundModErr;
    }

    var existingCreatedAt = Number(existingRaw.createdAt) || now;
    var nextUpdatedAt = Math.max(now, existingCreatedAt);
    var nextAdvancedConfig = Object.assign({}, existingAdv, {
      modulesInitialized: true,
      modules: nextModules
    });

    var updatedRecord = Object.assign({}, deepClone(existingRaw), {
      id: String(existingRaw.id || ctx.pid),
      userId: ctx.ownerUid,
      type: 'custom',
      isBuiltin: false,
      createdAt: existingCreatedAt,
      advancedConfig: nextAdvancedConfig,
      updatedAt: nextUpdatedAt
    });

    await dbPutConfig(ctx.storageKey, updatedRecord);
    return {
      preset: deepClone(updatedRecord),
      module: deepClone(targetModule),
      modules: deepClone(nextModules)
    };
  }

  async function updateZhiyuPromptPresetModulePriority(presetId, moduleId, priority, options) {
    var pidCheck = String(presetId == null ? '' : presetId).trim();
    if (!pidCheck || pidCheck === BUILTIN_ZHIYU_PROMPT_PRESET_ID) {
      var builtinErr = new Error('内置默认预设不支持修改规则优先级');
      builtinErr.code = 'BUILTIN_READONLY';
      throw builtinErr;
    }
    var mid = String(moduleId == null ? '' : moduleId).trim();
    if (!mid) {
      var idErr = new Error('未找到对应的提示词模块');
      idErr.code = 'MODULE_NOT_FOUND';
      throw idErr;
    }
    var prio = String(priority == null ? '' : priority).trim();
    if (ZHIYU_PROMPT_PRIORITIES.indexOf(prio) < 0) {
      var prioErr = new Error('规则优先级选项无效');
      prioErr.code = 'INVALID_MODULE_PRIORITY';
      throw prioErr;
    }
    var ctx = await loadEditableZhiyuPromptPreset(pidCheck, options, '内置默认预设不支持修改规则优先级');
    var existingRaw = ctx.existingRaw;
    var existingAdv = existingRaw.advancedConfig && typeof existingRaw.advancedConfig === 'object' && !Array.isArray(existingRaw.advancedConfig)
      ? deepClone(existingRaw.advancedConfig)
      : {};
    var currentModules = Array.isArray(existingAdv.modules)
      ? getZhiyuPromptPresetModules(existingRaw)
      : [];

    var now = Date.now();
    var targetModule = null;
    var nextModules = currentModules.map(function(mod) {
      if (mod.id === mid) {
        var modCreatedAt = Number(mod.createdAt) || now;
        var nextMod = Object.assign({}, deepClone(mod), {
          id: mod.id,
          createdAt: modCreatedAt,
          enabled: mod.enabled === true,
          injectionPosition: normalizeZhiyuPromptInjectionPosition(mod.injectionPosition),
          priority: prio,
          updatedAt: Math.max(now, modCreatedAt)
        });
        targetModule = nextMod;
        return nextMod;
      }
      return mod;
    });

    if (!targetModule) {
      var notFoundModErr = new Error('未找到对应的提示词模块');
      notFoundModErr.code = 'MODULE_NOT_FOUND';
      throw notFoundModErr;
    }

    var existingCreatedAt = Number(existingRaw.createdAt) || now;
    var nextUpdatedAt = Math.max(now, existingCreatedAt);
    var nextAdvancedConfig = Object.assign({}, existingAdv, {
      modulesInitialized: true,
      modules: nextModules
    });

    var updatedRecord = Object.assign({}, deepClone(existingRaw), {
      id: String(existingRaw.id || ctx.pid),
      userId: ctx.ownerUid,
      type: 'custom',
      isBuiltin: false,
      createdAt: existingCreatedAt,
      advancedConfig: nextAdvancedConfig,
      updatedAt: nextUpdatedAt
    });

    await dbPutConfig(ctx.storageKey, updatedRecord);
    return {
      preset: deepClone(updatedRecord),
      module: deepClone(targetModule),
      modules: deepClone(nextModules)
    };
  }

  async function migrateZhiyuPromptPresetModuleEntries(presetId, options) {
    var pid = String(presetId == null ? '' : presetId).trim();
    if (!pid || pid === BUILTIN_ZHIYU_PROMPT_PRESET_ID) return null;
    var opts = options && typeof options === 'object' ? options : {};
    var uid = getCurrentUserId(opts.userId);
    var storageKey = KEYS.ZHIYU_PROMPT_PRESET_PREFIX + pid;
    var existingRaw = await dbGetConfig(storageKey);
    if (!existingRaw || typeof existingRaw !== 'object' || Array.isArray(existingRaw)) return null;
    if (existingRaw.type === 'builtin' || existingRaw.isBuiltin === true || existingRaw.id === BUILTIN_ZHIYU_PROMPT_PRESET_ID) {
      return null;
    }
    var ownerUid = sanitizeUserId(existingRaw.userId);
    if (!ownerUid || ownerUid !== uid) return null;

    var existingAdv = existingRaw.advancedConfig && typeof existingRaw.advancedConfig === 'object' && !Array.isArray(existingRaw.advancedConfig)
      ? existingRaw.advancedConfig
      : null;
    if (!existingAdv || !Array.isArray(existingAdv.modules) || existingAdv.modules.length === 0) {
      return {
        preset: deepClone(existingRaw),
        modules: getZhiyuPromptPresetModules(existingRaw),
        migrated: false
      };
    }

    var needsMigration = false;
    for (var i = 0; i < existingAdv.modules.length; i++) {
      var rawMod = existingAdv.modules[i];
      if (!rawMod || typeof rawMod !== 'object') continue;
      if (
        !Array.isArray(rawMod.entries) ||
        rawMod.legacyContentMigrated !== true ||
        rawMod.entryConfigMigrated !== true
      ) {
        needsMigration = true;
        break;
      }
      for (var ei = 0; ei < rawMod.entries.length; ei++) {
        var rawEntry = rawMod.entries[ei];
        if (
          !rawEntry ||
          typeof rawEntry !== 'object' ||
          !isValidDreamPromptInjectionPosition(rawEntry.injectionPosition) ||
          !isValidDreamPromptPriority(rawEntry.priority)
        ) {
          needsMigration = true;
          break;
        }
      }
      if (needsMigration) break;
    }

    var normalizedModules = getZhiyuPromptPresetModules(existingRaw).map(function(mod) {
      return Object.assign({}, mod, {
        legacyContentMigrated: true,
        entryConfigMigrated: true
      });
    });
    if (!needsMigration) {
      return {
        preset: deepClone(existingRaw),
        modules: deepClone(normalizedModules),
        migrated: false
      };
    }

    var nextAdvancedConfig = Object.assign({}, deepClone(existingAdv), {
      modulesInitialized: true,
      modules: normalizedModules
    });
    var updatedRecord = Object.assign({}, deepClone(existingRaw), {
      id: String(existingRaw.id || pid),
      userId: ownerUid,
      type: 'custom',
      isBuiltin: false,
      advancedConfig: nextAdvancedConfig
    });
    await dbPutConfig(storageKey, updatedRecord);
    return {
      preset: deepClone(updatedRecord),
      modules: deepClone(normalizedModules),
      migrated: true
    };
  }

  async function createZhiyuPromptPresetModuleEntry(presetId, moduleId, input, options) {
    var pidCheck = String(presetId == null ? '' : presetId).trim();
    if (!pidCheck || pidCheck === BUILTIN_ZHIYU_PROMPT_PRESET_ID) {
      var builtinErr = new Error('内置默认预设不支持添加提示词');
      builtinErr.code = 'BUILTIN_READONLY';
      throw builtinErr;
    }
    var mid = String(moduleId == null ? '' : moduleId).trim();
    if (!mid) {
      var idErr = new Error('未找到对应的提示词模块');
      idErr.code = 'MODULE_NOT_FOUND';
      throw idErr;
    }
    var validated = validateZhiyuPromptEntryInput(input);
    var ctx = await loadEditableZhiyuPromptPreset(pidCheck, options, '内置默认预设不支持添加提示词');
    var existingRaw = ctx.existingRaw;
    var existingAdv = existingRaw.advancedConfig && typeof existingRaw.advancedConfig === 'object' && !Array.isArray(existingRaw.advancedConfig)
      ? deepClone(existingRaw.advancedConfig)
      : {};
    var currentModules = Array.isArray(existingAdv.modules)
      ? getZhiyuPromptPresetModules(existingRaw)
      : [];

    var now = Date.now();
    var targetModule = null;
    var createdEntry = null;
    var nextEntriesList = null;

    var nextModules = currentModules.map(function(mod) {
      if (mod.id === mid) {
        var modCreatedAt = Number(mod.createdAt) || now;
        var existingEntries = Array.isArray(mod.entries) ? deepClone(mod.entries) : [];
        var entryIdSet = {};
        for (var ei = 0; ei < existingEntries.length; ei++) {
          entryIdSet[existingEntries[ei].id] = true;
        }
        var newEntryId = generateZhiyuPromptEntryId();
        while (entryIdSet[newEntryId]) {
          newEntryId = generateZhiyuPromptEntryId();
        }
        createdEntry = {
          id: newEntryId,
          title: validated.title,
          content: validated.content,
          enabled: true,
          injectionPosition: validated.injectionPosition,
          priority: validated.priority,
          createdAt: now,
          updatedAt: now
        };
        nextEntriesList = existingEntries.concat([createdEntry]);
        var nextMod = Object.assign({}, deepClone(mod), {
          id: mod.id,
          createdAt: modCreatedAt,
          enabled: mod.enabled === true,
          entries: nextEntriesList,
          legacyContentMigrated: true,
          entryConfigMigrated: true,
          updatedAt: Math.max(now, modCreatedAt)
        });
        targetModule = nextMod;
        return nextMod;
      }
      return mod;
    });

    if (!targetModule || !createdEntry) {
      var notFoundModErr = new Error('未找到对应的提示词模块');
      notFoundModErr.code = 'MODULE_NOT_FOUND';
      throw notFoundModErr;
    }

    var existingCreatedAt = Number(existingRaw.createdAt) || now;
    var nextUpdatedAt = Math.max(now, existingCreatedAt);
    var nextAdvancedConfig = Object.assign({}, existingAdv, {
      modulesInitialized: true,
      modules: nextModules
    });

    var updatedRecord = Object.assign({}, deepClone(existingRaw), {
      id: String(existingRaw.id || ctx.pid),
      userId: ctx.ownerUid,
      type: 'custom',
      isBuiltin: false,
      createdAt: existingCreatedAt,
      advancedConfig: nextAdvancedConfig,
      updatedAt: nextUpdatedAt
    });

    await dbPutConfig(ctx.storageKey, updatedRecord);
    return {
      preset: deepClone(updatedRecord),
      module: deepClone(targetModule),
      entry: deepClone(createdEntry),
      entries: deepClone(nextEntriesList),
      modules: deepClone(nextModules)
    };
  }

  async function updateZhiyuPromptPresetModuleEntryInjectionPosition(presetId, moduleId, entryId, injectionPosition, options) {
    var pidCheck = String(presetId == null ? '' : presetId).trim();
    if (!pidCheck || pidCheck === BUILTIN_ZHIYU_PROMPT_PRESET_ID) {
      var builtinErr = new Error('内置默认预设不支持修改注入位置');
      builtinErr.code = 'BUILTIN_READONLY';
      throw builtinErr;
    }
    var mid = String(moduleId == null ? '' : moduleId).trim();
    if (!mid) {
      var modIdErr = new Error('未找到对应的提示词模块');
      modIdErr.code = 'MODULE_NOT_FOUND';
      throw modIdErr;
    }
    var eid = String(entryId == null ? '' : entryId).trim();
    if (!eid) {
      var entryIdErr = new Error('未找到对应的提示词条目');
      entryIdErr.code = 'ENTRY_NOT_FOUND';
      throw entryIdErr;
    }
    var pos = String(injectionPosition == null ? '' : injectionPosition).trim();
    if (!isValidDreamPromptInjectionPosition(pos)) {
      var posErr = new Error('注入位置选项无效');
      posErr.code = 'INVALID_ENTRY_INJECTION_POSITION';
      throw posErr;
    }
    var ctx = await loadEditableZhiyuPromptPreset(pidCheck, options, '内置默认预设不支持修改注入位置');
    var existingRaw = ctx.existingRaw;
    var existingAdv = existingRaw.advancedConfig && typeof existingRaw.advancedConfig === 'object' && !Array.isArray(existingRaw.advancedConfig)
      ? deepClone(existingRaw.advancedConfig)
      : {};
    var currentModules = Array.isArray(existingAdv.modules)
      ? getZhiyuPromptPresetModules(existingRaw)
      : [];

    var now = Date.now();
    var targetModule = null;
    var targetEntry = null;
    var nextEntriesList = null;

    var nextModules = currentModules.map(function(mod) {
      if (mod.id === mid) {
        var modCreatedAt = Number(mod.createdAt) || now;
        var existingEntries = Array.isArray(mod.entries) ? deepClone(mod.entries) : [];
        nextEntriesList = existingEntries.map(function(entry) {
          if (entry.id === eid) {
            var entryCreatedAt = Number(entry.createdAt) || now;
            var nextEntry = Object.assign({}, deepClone(entry), {
              id: entry.id,
              title: entry.title,
              content: entry.content,
              enabled: isZhiyuPromptEntryEnabled(entry),
              injectionPosition: pos,
              priority: getZhiyuPromptEntryPriority(entry),
              createdAt: entryCreatedAt,
              updatedAt: Math.max(now, entryCreatedAt)
            });
            targetEntry = nextEntry;
            return nextEntry;
          }
          return entry;
        });
        var nextMod = Object.assign({}, deepClone(mod), {
          id: mod.id,
          createdAt: modCreatedAt,
          enabled: mod.enabled === true,
          entries: nextEntriesList,
          legacyContentMigrated: true,
          entryConfigMigrated: true,
          updatedAt: Math.max(now, modCreatedAt)
        });
        targetModule = nextMod;
        return nextMod;
      }
      return mod;
    });

    if (!targetModule) {
      var notFoundModErr = new Error('未找到对应的提示词模块');
      notFoundModErr.code = 'MODULE_NOT_FOUND';
      throw notFoundModErr;
    }
    if (!targetEntry) {
      var notFoundEntryErr = new Error('未找到对应的提示词条目');
      notFoundEntryErr.code = 'ENTRY_NOT_FOUND';
      throw notFoundEntryErr;
    }

    var existingCreatedAt = Number(existingRaw.createdAt) || now;
    var nextUpdatedAt = Math.max(now, existingCreatedAt);
    var nextAdvancedConfig = Object.assign({}, existingAdv, {
      modulesInitialized: true,
      modules: nextModules
    });

    var updatedRecord = Object.assign({}, deepClone(existingRaw), {
      id: String(existingRaw.id || ctx.pid),
      userId: ctx.ownerUid,
      type: 'custom',
      isBuiltin: false,
      createdAt: existingCreatedAt,
      advancedConfig: nextAdvancedConfig,
      updatedAt: nextUpdatedAt
    });

    await dbPutConfig(ctx.storageKey, updatedRecord);
    return {
      preset: deepClone(updatedRecord),
      module: deepClone(targetModule),
      entry: deepClone(targetEntry),
      entries: deepClone(nextEntriesList),
      modules: deepClone(nextModules)
    };
  }

  async function updateZhiyuPromptPresetModuleEntryPriority(presetId, moduleId, entryId, priority, options) {
    var pidCheck = String(presetId == null ? '' : presetId).trim();
    if (!pidCheck || pidCheck === BUILTIN_ZHIYU_PROMPT_PRESET_ID) {
      var builtinErr = new Error('内置默认预设不支持修改规则优先级');
      builtinErr.code = 'BUILTIN_READONLY';
      throw builtinErr;
    }
    var mid = String(moduleId == null ? '' : moduleId).trim();
    if (!mid) {
      var modIdErr = new Error('未找到对应的提示词模块');
      modIdErr.code = 'MODULE_NOT_FOUND';
      throw modIdErr;
    }
    var eid = String(entryId == null ? '' : entryId).trim();
    if (!eid) {
      var entryIdErr = new Error('未找到对应的提示词条目');
      entryIdErr.code = 'ENTRY_NOT_FOUND';
      throw entryIdErr;
    }
    var prio = String(priority == null ? '' : priority).trim();
    if (!isValidDreamPromptPriority(prio)) {
      var prioErr = new Error('规则优先级选项无效');
      prioErr.code = 'INVALID_ENTRY_PRIORITY';
      throw prioErr;
    }
    var ctx = await loadEditableZhiyuPromptPreset(pidCheck, options, '内置默认预设不支持修改规则优先级');
    var existingRaw = ctx.existingRaw;
    var existingAdv = existingRaw.advancedConfig && typeof existingRaw.advancedConfig === 'object' && !Array.isArray(existingRaw.advancedConfig)
      ? deepClone(existingRaw.advancedConfig)
      : {};
    var currentModules = Array.isArray(existingAdv.modules)
      ? getZhiyuPromptPresetModules(existingRaw)
      : [];

    var now = Date.now();
    var targetModule = null;
    var targetEntry = null;
    var nextEntriesList = null;

    var nextModules = currentModules.map(function(mod) {
      if (mod.id === mid) {
        var modCreatedAt = Number(mod.createdAt) || now;
        var existingEntries = Array.isArray(mod.entries) ? deepClone(mod.entries) : [];
        nextEntriesList = existingEntries.map(function(entry) {
          if (entry.id === eid) {
            var entryCreatedAt = Number(entry.createdAt) || now;
            var nextEntry = Object.assign({}, deepClone(entry), {
              id: entry.id,
              title: entry.title,
              content: entry.content,
              enabled: isZhiyuPromptEntryEnabled(entry),
              injectionPosition: getZhiyuPromptEntryInjectionPosition(entry),
              priority: prio,
              createdAt: entryCreatedAt,
              updatedAt: Math.max(now, entryCreatedAt)
            });
            targetEntry = nextEntry;
            return nextEntry;
          }
          return entry;
        });
        var nextMod = Object.assign({}, deepClone(mod), {
          id: mod.id,
          createdAt: modCreatedAt,
          enabled: mod.enabled === true,
          entries: nextEntriesList,
          legacyContentMigrated: true,
          entryConfigMigrated: true,
          updatedAt: Math.max(now, modCreatedAt)
        });
        targetModule = nextMod;
        return nextMod;
      }
      return mod;
    });

    if (!targetModule) {
      var notFoundModErr = new Error('未找到对应的提示词模块');
      notFoundModErr.code = 'MODULE_NOT_FOUND';
      throw notFoundModErr;
    }
    if (!targetEntry) {
      var notFoundEntryErr = new Error('未找到对应的提示词条目');
      notFoundEntryErr.code = 'ENTRY_NOT_FOUND';
      throw notFoundEntryErr;
    }

    var existingCreatedAt = Number(existingRaw.createdAt) || now;
    var nextUpdatedAt = Math.max(now, existingCreatedAt);
    var nextAdvancedConfig = Object.assign({}, existingAdv, {
      modulesInitialized: true,
      modules: nextModules
    });

    var updatedRecord = Object.assign({}, deepClone(existingRaw), {
      id: String(existingRaw.id || ctx.pid),
      userId: ctx.ownerUid,
      type: 'custom',
      isBuiltin: false,
      createdAt: existingCreatedAt,
      advancedConfig: nextAdvancedConfig,
      updatedAt: nextUpdatedAt
    });

    await dbPutConfig(ctx.storageKey, updatedRecord);
    return {
      preset: deepClone(updatedRecord),
      module: deepClone(targetModule),
      entry: deepClone(targetEntry),
      entries: deepClone(nextEntriesList),
      modules: deepClone(nextModules)
    };
  }

  async function updateZhiyuPromptPresetModuleEntry(presetId, moduleId, entryId, patch, options) {
    var pidCheck = String(presetId == null ? '' : presetId).trim();
    if (!pidCheck || pidCheck === BUILTIN_ZHIYU_PROMPT_PRESET_ID) {
      var builtinErr = new Error('内置默认预设不支持编辑提示词条目');
      builtinErr.code = 'BUILTIN_READONLY';
      throw builtinErr;
    }
    var mid = String(moduleId == null ? '' : moduleId).trim();
    if (!mid) {
      var modIdErr = new Error('未找到对应的提示词模块');
      modIdErr.code = 'MODULE_NOT_FOUND';
      throw modIdErr;
    }
    var eid = String(entryId == null ? '' : entryId).trim();
    if (!eid) {
      var entryIdErr = new Error('未找到对应的提示词条目');
      entryIdErr.code = 'ENTRY_NOT_FOUND';
      throw entryIdErr;
    }
    var srcPatch = patch && typeof patch === 'object' ? patch : {};
    var validated = validateZhiyuPromptEntryInput({
      title: srcPatch.title,
      content: srcPatch.content
    });
    var ctx = await loadEditableZhiyuPromptPreset(pidCheck, options, '内置默认预设不支持编辑提示词条目');
    var existingRaw = ctx.existingRaw;
    var existingAdv = existingRaw.advancedConfig && typeof existingRaw.advancedConfig === 'object' && !Array.isArray(existingRaw.advancedConfig)
      ? deepClone(existingRaw.advancedConfig)
      : {};
    var currentModules = Array.isArray(existingAdv.modules)
      ? getZhiyuPromptPresetModules(existingRaw)
      : [];

    var now = Date.now();
    var targetModule = null;
    var targetEntry = null;
    var nextEntriesList = null;

    var nextModules = currentModules.map(function(mod) {
      if (mod.id === mid) {
        var modCreatedAt = Number(mod.createdAt) || now;
        var existingEntries = Array.isArray(mod.entries) ? deepClone(mod.entries) : [];
        nextEntriesList = existingEntries.map(function(entry) {
          if (entry.id === eid) {
            var entryCreatedAt = Number(entry.createdAt) || now;
            var nextEntry = Object.assign({}, deepClone(entry), {
              id: entry.id,
              title: validated.title,
              content: validated.content,
              enabled: isZhiyuPromptEntryEnabled(entry),
              injectionPosition: getZhiyuPromptEntryInjectionPosition(entry),
              priority: getZhiyuPromptEntryPriority(entry),
              createdAt: entryCreatedAt,
              updatedAt: Math.max(now, entryCreatedAt)
            });
            targetEntry = nextEntry;
            return nextEntry;
          }
          return entry;
        });
        var nextMod = Object.assign({}, deepClone(mod), {
          id: mod.id,
          createdAt: modCreatedAt,
          enabled: mod.enabled === true,
          entries: nextEntriesList,
          legacyContentMigrated: true,
          entryConfigMigrated: true,
          updatedAt: Math.max(now, modCreatedAt)
        });
        targetModule = nextMod;
        return nextMod;
      }
      return mod;
    });

    if (!targetModule) {
      var notFoundModErr = new Error('未找到对应的提示词模块');
      notFoundModErr.code = 'MODULE_NOT_FOUND';
      throw notFoundModErr;
    }
    if (!targetEntry) {
      var notFoundEntryErr = new Error('未找到对应的提示词条目');
      notFoundEntryErr.code = 'ENTRY_NOT_FOUND';
      throw notFoundEntryErr;
    }

    var existingCreatedAt = Number(existingRaw.createdAt) || now;
    var nextUpdatedAt = Math.max(now, existingCreatedAt);
    var nextAdvancedConfig = Object.assign({}, existingAdv, {
      modulesInitialized: true,
      modules: nextModules
    });

    var updatedRecord = Object.assign({}, deepClone(existingRaw), {
      id: String(existingRaw.id || ctx.pid),
      userId: ctx.ownerUid,
      type: 'custom',
      isBuiltin: false,
      createdAt: existingCreatedAt,
      advancedConfig: nextAdvancedConfig,
      updatedAt: nextUpdatedAt
    });

    await dbPutConfig(ctx.storageKey, updatedRecord);
    return {
      preset: deepClone(updatedRecord),
      module: deepClone(targetModule),
      entry: deepClone(targetEntry),
      entries: deepClone(nextEntriesList),
      modules: deepClone(nextModules)
    };
  }

  async function setZhiyuPromptPresetModuleEntryEnabled(presetId, moduleId, entryId, enabled, options) {
    var pidCheck = String(presetId == null ? '' : presetId).trim();
    if (!pidCheck || pidCheck === BUILTIN_ZHIYU_PROMPT_PRESET_ID) {
      var builtinErr = new Error('内置默认预设不支持修改条目开关');
      builtinErr.code = 'BUILTIN_READONLY';
      throw builtinErr;
    }
    var mid = String(moduleId == null ? '' : moduleId).trim();
    if (!mid) {
      var modIdErr = new Error('未找到对应的提示词模块');
      modIdErr.code = 'MODULE_NOT_FOUND';
      throw modIdErr;
    }
    var eid = String(entryId == null ? '' : entryId).trim();
    if (!eid) {
      var entryIdErr = new Error('未找到对应的提示词条目');
      entryIdErr.code = 'ENTRY_NOT_FOUND';
      throw entryIdErr;
    }
    var ctx = await loadEditableZhiyuPromptPreset(pidCheck, options, '内置默认预设不支持修改条目开关');
    var existingRaw = ctx.existingRaw;
    var existingAdv = existingRaw.advancedConfig && typeof existingRaw.advancedConfig === 'object' && !Array.isArray(existingRaw.advancedConfig)
      ? deepClone(existingRaw.advancedConfig)
      : {};
    var currentModules = Array.isArray(existingAdv.modules)
      ? getZhiyuPromptPresetModules(existingRaw)
      : [];

    var now = Date.now();
    var targetModule = null;
    var targetEntry = null;
    var nextEntriesList = null;

    var nextModules = currentModules.map(function(mod) {
      if (mod.id === mid) {
        var modCreatedAt = Number(mod.createdAt) || now;
        var existingEntries = Array.isArray(mod.entries) ? deepClone(mod.entries) : [];
        nextEntriesList = existingEntries.map(function(entry) {
          if (entry.id === eid) {
            var entryCreatedAt = Number(entry.createdAt) || now;
            var nextEntry = Object.assign({}, deepClone(entry), {
              id: entry.id,
              title: entry.title,
              content: entry.content,
              enabled: !!enabled,
              injectionPosition: getZhiyuPromptEntryInjectionPosition(entry),
              priority: getZhiyuPromptEntryPriority(entry),
              createdAt: entryCreatedAt,
              updatedAt: Math.max(now, entryCreatedAt)
            });
            targetEntry = nextEntry;
            return nextEntry;
          }
          return entry;
        });
        var nextMod = Object.assign({}, deepClone(mod), {
          id: mod.id,
          createdAt: modCreatedAt,
          enabled: mod.enabled === true,
          entries: nextEntriesList,
          legacyContentMigrated: true,
          entryConfigMigrated: true,
          updatedAt: Math.max(now, modCreatedAt)
        });
        targetModule = nextMod;
        return nextMod;
      }
      return mod;
    });

    if (!targetModule) {
      var notFoundModErr = new Error('未找到对应的提示词模块');
      notFoundModErr.code = 'MODULE_NOT_FOUND';
      throw notFoundModErr;
    }
    if (!targetEntry) {
      var notFoundEntryErr = new Error('未找到对应的提示词条目');
      notFoundEntryErr.code = 'ENTRY_NOT_FOUND';
      throw notFoundEntryErr;
    }

    var existingCreatedAt = Number(existingRaw.createdAt) || now;
    var nextUpdatedAt = Math.max(now, existingCreatedAt);
    var nextAdvancedConfig = Object.assign({}, existingAdv, {
      modulesInitialized: true,
      modules: nextModules
    });

    var updatedRecord = Object.assign({}, deepClone(existingRaw), {
      id: String(existingRaw.id || ctx.pid),
      userId: ctx.ownerUid,
      type: 'custom',
      isBuiltin: false,
      createdAt: existingCreatedAt,
      advancedConfig: nextAdvancedConfig,
      updatedAt: nextUpdatedAt
    });

    await dbPutConfig(ctx.storageKey, updatedRecord);
    return {
      preset: deepClone(updatedRecord),
      module: deepClone(targetModule),
      entry: deepClone(targetEntry),
      entries: deepClone(nextEntriesList),
      modules: deepClone(nextModules)
    };
  }

  async function reorderZhiyuPromptPresetModuleEntries(presetId, moduleId, orderedEntryIds, options) {
    var pidCheck = String(presetId == null ? '' : presetId).trim();
    if (!pidCheck || pidCheck === BUILTIN_ZHIYU_PROMPT_PRESET_ID) {
      var builtinErr = new Error('内置默认预设不支持调整顺序');
      builtinErr.code = 'BUILTIN_READONLY';
      throw builtinErr;
    }
    var mid = String(moduleId == null ? '' : moduleId).trim();
    if (!mid) {
      var modIdErr = new Error('未找到对应的提示词模块');
      modIdErr.code = 'MODULE_NOT_FOUND';
      throw modIdErr;
    }
    if (!Array.isArray(orderedEntryIds) || orderedEntryIds.length === 0) {
      var invalidErr = new Error('提示词条目排序数据无效');
      invalidErr.code = 'INVALID_ENTRY_ORDER';
      throw invalidErr;
    }
    var ctx = await loadEditableZhiyuPromptPreset(pidCheck, options, '内置默认预设不支持调整顺序');
    var existingRaw = ctx.existingRaw;
    var existingAdv = existingRaw.advancedConfig && typeof existingRaw.advancedConfig === 'object' && !Array.isArray(existingRaw.advancedConfig)
      ? deepClone(existingRaw.advancedConfig)
      : {};
    var currentModules = Array.isArray(existingAdv.modules)
      ? getZhiyuPromptPresetModules(existingRaw)
      : [];

    var now = Date.now();
    var targetModule = null;
    var nextEntriesList = null;
    var entryNotFoundErr = null;
    var emptyEntriesErr = null;

    var nextModules = currentModules.map(function(mod) {
      if (mod.id === mid) {
        var modCreatedAt = Number(mod.createdAt) || now;
        var existingEntries = Array.isArray(mod.entries) ? deepClone(mod.entries) : [];
        if (existingEntries.length === 0) {
          emptyEntriesErr = new Error('当前模块暂无可排序的提示词条目');
          emptyEntriesErr.code = 'ENTRY_NOT_FOUND';
          return mod;
        }
        var entryMap = {};
        for (var i = 0; i < existingEntries.length; i++) {
          entryMap[existingEntries[i].id] = deepClone(existingEntries[i]);
        }

        var reordered = [];
        var seenIds = {};
        for (var j = 0; j < orderedEntryIds.length; j++) {
          var eid = String(orderedEntryIds[j] || '').trim();
          if (!eid || !entryMap[eid]) {
            entryNotFoundErr = new Error('未找到对应的提示词条目');
            entryNotFoundErr.code = 'ENTRY_NOT_FOUND';
            return mod;
          }
          if (!seenIds[eid]) {
            seenIds[eid] = true;
            reordered.push(entryMap[eid]);
          }
        }
        for (var k = 0; k < existingEntries.length; k++) {
          var restEntry = existingEntries[k];
          if (!seenIds[restEntry.id]) {
            seenIds[restEntry.id] = true;
            reordered.push(deepClone(restEntry));
          }
        }

        nextEntriesList = reordered;
        var nextMod = Object.assign({}, deepClone(mod), {
          id: mod.id,
          createdAt: modCreatedAt,
          enabled: mod.enabled === true,
          entries: nextEntriesList,
          legacyContentMigrated: true,
          entryConfigMigrated: true,
          updatedAt: Math.max(now, modCreatedAt)
        });
        targetModule = nextMod;
        return nextMod;
      }
      return mod;
    });

    if (emptyEntriesErr) {
      throw emptyEntriesErr;
    }
    if (entryNotFoundErr) {
      throw entryNotFoundErr;
    }
    if (!targetModule || !Array.isArray(nextEntriesList)) {
      var notFoundModErr = new Error('未找到对应的提示词模块');
      notFoundModErr.code = 'MODULE_NOT_FOUND';
      throw notFoundModErr;
    }

    var existingCreatedAt = Number(existingRaw.createdAt) || now;
    var nextUpdatedAt = Math.max(now, existingCreatedAt);
    var nextAdvancedConfig = Object.assign({}, existingAdv, {
      modulesInitialized: true,
      modules: nextModules
    });

    var updatedRecord = Object.assign({}, deepClone(existingRaw), {
      id: String(existingRaw.id || ctx.pid),
      userId: ctx.ownerUid,
      type: 'custom',
      isBuiltin: false,
      createdAt: existingCreatedAt,
      advancedConfig: nextAdvancedConfig,
      updatedAt: nextUpdatedAt
    });

    await dbPutConfig(ctx.storageKey, updatedRecord);
    return {
      preset: deepClone(updatedRecord),
      module: deepClone(targetModule),
      entries: deepClone(nextEntriesList),
      modules: deepClone(nextModules)
    };
  }

  async function duplicateZhiyuPromptPresetModuleEntry(presetId, moduleId, entryId, options) {
    var pidCheck = String(presetId == null ? '' : presetId).trim();
    if (!pidCheck || pidCheck === BUILTIN_ZHIYU_PROMPT_PRESET_ID) {
      var builtinErr = new Error('内置默认预设不支持复制提示词条目');
      builtinErr.code = 'BUILTIN_READONLY';
      throw builtinErr;
    }
    var mid = String(moduleId == null ? '' : moduleId).trim();
    if (!mid) {
      var modIdErr = new Error('未找到对应的提示词模块');
      modIdErr.code = 'MODULE_NOT_FOUND';
      throw modIdErr;
    }
    var eid = String(entryId == null ? '' : entryId).trim();
    if (!eid) {
      var entryIdErr = new Error('未找到对应的提示词条目');
      entryIdErr.code = 'ENTRY_NOT_FOUND';
      throw entryIdErr;
    }
    var ctx = await loadEditableZhiyuPromptPreset(pidCheck, options, '内置默认预设不支持复制提示词条目');
    var existingRaw = ctx.existingRaw;
    var existingAdv = existingRaw.advancedConfig && typeof existingRaw.advancedConfig === 'object' && !Array.isArray(existingRaw.advancedConfig)
      ? deepClone(existingRaw.advancedConfig)
      : {};
    var currentModules = Array.isArray(existingAdv.modules)
      ? getZhiyuPromptPresetModules(existingRaw)
      : [];

    var now = Date.now();
    var targetModule = null;
    var sourceEntryCopy = null;
    var duplicatedEntry = null;
    var nextEntriesList = null;
    var insertIndex = -1;

    var nextModules = currentModules.map(function(mod) {
      if (mod.id === mid) {
        var modCreatedAt = Number(mod.createdAt) || now;
        var existingEntries = Array.isArray(mod.entries) ? deepClone(mod.entries) : [];
        var sourceIdx = -1;
        var entryIdSet = {};
        var existingTitles = [];
        for (var i = 0; i < existingEntries.length; i++) {
          var item = existingEntries[i];
          if (item && item.id) {
            entryIdSet[item.id] = true;
            if (item.id === eid) {
              sourceIdx = i;
            }
          }
          if (item && typeof item.title === 'string') {
            existingTitles.push(item.title);
          }
        }
        if (sourceIdx < 0) {
          targetModule = mod;
          return mod;
        }
        var sourceEntry = existingEntries[sourceIdx];
        sourceEntryCopy = deepClone(sourceEntry);
        var newEntryId = generateZhiyuPromptEntryId();
        while (entryIdSet[newEntryId] || newEntryId === sourceEntry.id) {
          newEntryId = generateZhiyuPromptEntryId();
        }
        var duplicateTitle = buildDuplicateZhiyuPromptEntryTitle(sourceEntry.title, existingTitles);
        duplicatedEntry = {
          id: newEntryId,
          title: duplicateTitle,
          content: typeof sourceEntry.content === 'string' ? sourceEntry.content : '',
          enabled: isZhiyuPromptEntryEnabled(sourceEntry),
          injectionPosition: getZhiyuPromptEntryInjectionPosition(sourceEntry),
          priority: getZhiyuPromptEntryPriority(sourceEntry),
          createdAt: now,
          updatedAt: now
        };
        insertIndex = sourceIdx + 1;
        nextEntriesList = existingEntries
          .slice(0, insertIndex)
          .concat([duplicatedEntry])
          .concat(existingEntries.slice(insertIndex));
        var nextMod = Object.assign({}, deepClone(mod), {
          id: mod.id,
          createdAt: modCreatedAt,
          enabled: mod.enabled === true,
          entries: nextEntriesList,
          legacyContentMigrated: true,
          entryConfigMigrated: true,
          updatedAt: Math.max(now, modCreatedAt)
        });
        targetModule = nextMod;
        return nextMod;
      }
      return mod;
    });

    if (!targetModule) {
      var notFoundModErr = new Error('未找到对应的提示词模块');
      notFoundModErr.code = 'MODULE_NOT_FOUND';
      throw notFoundModErr;
    }
    if (!duplicatedEntry || !Array.isArray(nextEntriesList)) {
      var notFoundEntryErr = new Error('未找到对应的提示词条目');
      notFoundEntryErr.code = 'ENTRY_NOT_FOUND';
      throw notFoundEntryErr;
    }

    var existingCreatedAt = Number(existingRaw.createdAt) || now;
    var nextUpdatedAt = Math.max(now, existingCreatedAt);
    var nextAdvancedConfig = Object.assign({}, existingAdv, {
      modulesInitialized: true,
      modules: nextModules
    });

    var updatedRecord = Object.assign({}, deepClone(existingRaw), {
      id: String(existingRaw.id || ctx.pid),
      userId: ctx.ownerUid,
      type: 'custom',
      isBuiltin: false,
      createdAt: existingCreatedAt,
      advancedConfig: nextAdvancedConfig,
      updatedAt: nextUpdatedAt
    });

    await dbPutConfig(ctx.storageKey, updatedRecord);
    return {
      preset: deepClone(updatedRecord),
      module: deepClone(targetModule),
      entry: deepClone(duplicatedEntry),
      sourceEntry: deepClone(sourceEntryCopy),
      insertIndex: insertIndex,
      entries: deepClone(nextEntriesList),
      modules: deepClone(nextModules)
    };
  }

  async function deleteZhiyuPromptPresetModuleEntry(presetId, moduleId, entryId, options) {
    var pidCheck = String(presetId == null ? '' : presetId).trim();
    if (!pidCheck || pidCheck === BUILTIN_ZHIYU_PROMPT_PRESET_ID) {
      var builtinErr = new Error('内置默认预设不支持删除提示词条目');
      builtinErr.code = 'BUILTIN_READONLY';
      throw builtinErr;
    }
    var mid = String(moduleId == null ? '' : moduleId).trim();
    if (!mid) {
      var modIdErr = new Error('未找到对应的提示词模块');
      modIdErr.code = 'MODULE_NOT_FOUND';
      throw modIdErr;
    }
    var eid = String(entryId == null ? '' : entryId).trim();
    if (!eid) {
      var entryIdErr = new Error('未找到对应的提示词条目');
      entryIdErr.code = 'ENTRY_NOT_FOUND';
      throw entryIdErr;
    }
    var ctx = await loadEditableZhiyuPromptPreset(pidCheck, options, '内置默认预设不支持删除提示词条目');
    var existingRaw = ctx.existingRaw;
    var existingAdv = existingRaw.advancedConfig && typeof existingRaw.advancedConfig === 'object' && !Array.isArray(existingRaw.advancedConfig)
      ? deepClone(existingRaw.advancedConfig)
      : {};
    var currentModules = Array.isArray(existingAdv.modules)
      ? getZhiyuPromptPresetModules(existingRaw)
      : [];

    var now = Date.now();
    var targetModule = null;
    var deletedEntry = null;
    var deletedIndex = -1;
    var nextEntriesList = null;

    var nextModules = currentModules.map(function(mod) {
      if (mod.id === mid) {
        var modCreatedAt = Number(mod.createdAt) || now;
        var existingEntries = Array.isArray(mod.entries) ? deepClone(mod.entries) : [];
        var removeIdx = -1;
        for (var i = 0; i < existingEntries.length; i++) {
          if (existingEntries[i] && existingEntries[i].id === eid) {
            removeIdx = i;
            break;
          }
        }
        if (removeIdx < 0) {
          targetModule = mod;
          return mod;
        }
        deletedEntry = deepClone(existingEntries[removeIdx]);
        deletedIndex = removeIdx;
        nextEntriesList = existingEntries
          .slice(0, removeIdx)
          .concat(existingEntries.slice(removeIdx + 1));
        var nextMod = Object.assign({}, deepClone(mod), {
          id: mod.id,
          createdAt: modCreatedAt,
          enabled: mod.enabled === true,
          entries: nextEntriesList,
          legacyContentMigrated: true,
          entryConfigMigrated: true,
          updatedAt: Math.max(now, modCreatedAt)
        });
        targetModule = nextMod;
        return nextMod;
      }
      return mod;
    });

    if (!targetModule) {
      var notFoundModErr = new Error('未找到对应的提示词模块');
      notFoundModErr.code = 'MODULE_NOT_FOUND';
      throw notFoundModErr;
    }
    if (!deletedEntry || !Array.isArray(nextEntriesList)) {
      var notFoundEntryErr = new Error('未找到对应的提示词条目');
      notFoundEntryErr.code = 'ENTRY_NOT_FOUND';
      throw notFoundEntryErr;
    }

    var existingCreatedAt = Number(existingRaw.createdAt) || now;
    var nextUpdatedAt = Math.max(now, existingCreatedAt);
    var nextAdvancedConfig = Object.assign({}, existingAdv, {
      modulesInitialized: true,
      modules: nextModules
    });

    var updatedRecord = Object.assign({}, deepClone(existingRaw), {
      id: String(existingRaw.id || ctx.pid),
      userId: ctx.ownerUid,
      type: 'custom',
      isBuiltin: false,
      createdAt: existingCreatedAt,
      advancedConfig: nextAdvancedConfig,
      updatedAt: nextUpdatedAt
    });

    await dbPutConfig(ctx.storageKey, updatedRecord);
    return {
      preset: deepClone(updatedRecord),
      module: deepClone(targetModule),
      deletedEntry: deepClone(deletedEntry),
      deletedIndex: deletedIndex,
      entries: deepClone(nextEntriesList),
      modules: deepClone(nextModules)
    };
  }

  async function restoreZhiyuPromptPresetModuleEntry(presetId, moduleId, entrySnapshot, insertIndex, options) {
    var pidCheck = String(presetId == null ? '' : presetId).trim();
    if (!pidCheck || pidCheck === BUILTIN_ZHIYU_PROMPT_PRESET_ID) {
      var builtinErr = new Error('内置默认预设不支持恢复提示词条目');
      builtinErr.code = 'BUILTIN_READONLY';
      throw builtinErr;
    }
    var mid = String(moduleId == null ? '' : moduleId).trim();
    if (!mid) {
      var modIdErr = new Error('未找到对应的提示词模块');
      modIdErr.code = 'MODULE_NOT_FOUND';
      throw modIdErr;
    }
    var snapId = entrySnapshot && typeof entrySnapshot === 'object' ? String(entrySnapshot.id || '').trim() : '';
    if (!snapId) {
      var invalidSnapErr = new Error('无法恢复无效的提示词条目数据');
      invalidSnapErr.code = 'INVALID_ENTRY_SNAPSHOT';
      throw invalidSnapErr;
    }
    var ctx = await loadEditableZhiyuPromptPreset(pidCheck, options, '内置默认预设不支持恢复提示词条目');
    var existingRaw = ctx.existingRaw;
    var existingAdv = existingRaw.advancedConfig && typeof existingRaw.advancedConfig === 'object' && !Array.isArray(existingRaw.advancedConfig)
      ? deepClone(existingRaw.advancedConfig)
      : {};
    var currentModules = Array.isArray(existingAdv.modules)
      ? getZhiyuPromptPresetModules(existingRaw)
      : [];

    var now = Date.now();
    var targetModule = null;
    var restoredEntry = null;
    var nextEntriesList = null;
    var finalInsertIdx = -1;
    var alreadyExists = false;

    var nextModules = currentModules.map(function(mod) {
      if (mod.id === mid) {
        var modCreatedAt = Number(mod.createdAt) || now;
        var existingEntries = Array.isArray(mod.entries) ? deepClone(mod.entries) : [];
        var alreadyIdx = -1;
        for (var i = 0; i < existingEntries.length; i++) {
          if (existingEntries[i] && existingEntries[i].id === snapId) {
            alreadyIdx = i;
            break;
          }
        }
        if (alreadyIdx >= 0) {
          alreadyExists = true;
          restoredEntry = deepClone(existingEntries[alreadyIdx]);
          finalInsertIdx = alreadyIdx;
          nextEntriesList = existingEntries;
          targetModule = mod;
          return mod;
        }
        var snapCreatedAt = Number(entrySnapshot.createdAt) || now;
        var snapUpdatedAt = Number(entrySnapshot.updatedAt) || snapCreatedAt;
        var snapTitle = String(entrySnapshot.title == null ? '' : entrySnapshot.title).trim() || ZHIYU_PROMPT_DEFAULT_ENTRY_TITLE;
        if (snapTitle.length > ZHIYU_PROMPT_ENTRY_TITLE_MAX) {
          snapTitle = snapTitle.slice(0, ZHIYU_PROMPT_ENTRY_TITLE_MAX);
        }
        var snapContent = typeof entrySnapshot.content === 'string' ? entrySnapshot.content : '';
        if (snapContent.length > ZHIYU_PROMPT_ENTRY_CONTENT_MAX) {
          snapContent = snapContent.slice(0, ZHIYU_PROMPT_ENTRY_CONTENT_MAX);
        }
        restoredEntry = Object.assign({}, deepClone(entrySnapshot), {
          id: snapId,
          title: snapTitle,
          content: snapContent,
          enabled: isZhiyuPromptEntryEnabled(entrySnapshot),
          injectionPosition: getZhiyuPromptEntryInjectionPosition(entrySnapshot),
          priority: getZhiyuPromptEntryPriority(entrySnapshot),
          createdAt: snapCreatedAt,
          updatedAt: snapUpdatedAt
        });
        var rawIdx = Number(insertIndex);
        finalInsertIdx = Number.isFinite(rawIdx)
          ? Math.max(0, Math.min(existingEntries.length, Math.floor(rawIdx)))
          : existingEntries.length;
        nextEntriesList = existingEntries
          .slice(0, finalInsertIdx)
          .concat([restoredEntry])
          .concat(existingEntries.slice(finalInsertIdx));
        var nextMod = Object.assign({}, deepClone(mod), {
          id: mod.id,
          createdAt: modCreatedAt,
          enabled: mod.enabled === true,
          entries: nextEntriesList,
          legacyContentMigrated: true,
          entryConfigMigrated: true,
          updatedAt: Math.max(now, modCreatedAt)
        });
        targetModule = nextMod;
        return nextMod;
      }
      return mod;
    });

    if (!targetModule || !restoredEntry || !Array.isArray(nextEntriesList)) {
      var notFoundModErr = new Error('未找到对应的提示词模块');
      notFoundModErr.code = 'MODULE_NOT_FOUND';
      throw notFoundModErr;
    }

    if (alreadyExists) {
      return {
        preset: deepClone(existingRaw),
        module: deepClone(targetModule),
        entry: deepClone(restoredEntry),
        insertIndex: finalInsertIdx,
        entries: deepClone(nextEntriesList),
        modules: deepClone(nextModules)
      };
    }

    var existingCreatedAt = Number(existingRaw.createdAt) || now;
    var nextUpdatedAt = Math.max(now, existingCreatedAt);
    var nextAdvancedConfig = Object.assign({}, existingAdv, {
      modulesInitialized: true,
      modules: nextModules
    });

    var updatedRecord = Object.assign({}, deepClone(existingRaw), {
      id: String(existingRaw.id || ctx.pid),
      userId: ctx.ownerUid,
      type: 'custom',
      isBuiltin: false,
      createdAt: existingCreatedAt,
      advancedConfig: nextAdvancedConfig,
      updatedAt: nextUpdatedAt
    });

    await dbPutConfig(ctx.storageKey, updatedRecord);
    return {
      preset: deepClone(updatedRecord),
      module: deepClone(targetModule),
      entry: deepClone(restoredEntry),
      insertIndex: finalInsertIdx,
      entries: deepClone(nextEntriesList),
      modules: deepClone(nextModules)
    };
  }
})(typeof window !== 'undefined' ? window : globalThis);
