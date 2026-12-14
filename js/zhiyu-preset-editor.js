// zhiyu-preset-editor.js — 知屿预设移植阶段 2、3 & 4：预设内容编辑器、模块与条目管理、最终提示词预览
// 直接复用织梦（js/ai-workspace.js）真实实现，仅读写知屿独立预设存储接口。
(function(global) {
  'use strict';

  var NARRATIVE_STYLE_OPTIONS = [
    {
      value: 'delicate',
      emoji: '🌷',
      label: '细腻沉浸',
      desc: '注重人物情绪、动作细节和氛围描写。',
      suitable: '适合情感丰富、代入感强的故事。'
    },
    {
      value: 'cinematic',
      emoji: '🎬',
      label: '电影叙事',
      desc: '注重场景画面、动作和戏剧张力。',
      suitable: '适合剧情感较强的故事。'
    },
    {
      value: 'daily',
      emoji: '🍃',
      label: '自然日常',
      desc: '语言生活化，对话自然，减少过度修饰。',
      suitable: '适合日常陪伴、轻松互动。'
    },
    {
      value: 'dramatic',
      emoji: '🦋',
      label: '戏剧张力',
      desc: '注重人物冲突、情绪变化与情节转折。',
      suitable: '适合悬疑、情感拉扯等故事。'
    }
  ];

  var STORY_PACING_OPTIONS = [
    {
      value: 'slow',
      emoji: '🌸',
      label: '慢热',
      desc: '注重情节铺垫、人物关系和情感积累。',
      suitable: '不急于推进重大事件，让故事自然发展。'
    },
    {
      value: 'balanced',
      emoji: '🍃',
      label: '适中',
      desc: '平衡日常互动、情感描写与剧情推进。',
      suitable: '保持故事连贯，避免过快或过慢。'
    },
    {
      value: 'fast',
      emoji: '⚡',
      label: '紧凑',
      desc: '加快剧情推进，减少不必要的铺垫。',
      suitable: '增加有效事件与情节变化，但不跳过重要转折。'
    }
  ];

  var INTERACTION_STYLE_OPTIONS = [
    {
      value: 'gentle',
      emoji: '🌷',
      label: '温柔细腻',
      desc: '角色更注重情绪感知、细节回应和自然关怀。',
      suitable: '适合温馨、治愈、情感陪伴类剧情。'
    },
    {
      value: 'natural',
      emoji: '🍃',
      label: '自然真实',
      desc: '角色按照自身性格、处境和关系自然回应。不刻意迎合用户，允许合理的分歧与情绪变化。',
      suitable: '适合生活化、沉浸式互动。'
    },
    {
      value: 'proactive',
      emoji: '🦋',
      label: '主动推进',
      desc: '角色更愿意主动发起话题、行动和剧情事件。减少被动等待，但不替用户角色做决定。',
      suitable: '适合喜欢角色主动创造剧情的用户。'
    },
    {
      value: 'tension',
      emoji: '💗',
      label: '情感拉扯',
      desc: '注重人物之间的试探、克制、矛盾与情绪张力。通过自然对话和行为展现复杂的人物关系。',
      suitable: '适合慢热恋爱、双向暗恋等剧情。'
    }
  ];

  var SIMPLE_MODE_GROUPS = [
    {
      key: 'narrative-style',
      name: '叙事风格',
      icon: 'fa-solid fa-feather-pointed',
      helpTitle: '什么是叙事风格？',
      explain: '叙事风格决定故事的整体文字表达方式，不同风格会影响描写重点和阅读感受。',
      sceneLabel: '推荐建议',
      scene: '如果你不确定选择哪一种，可以先使用『细腻沉浸』。'
    },
    {
      key: 'story-pacing',
      name: '剧情节奏',
      icon: 'fa-solid fa-timeline',
      helpTitle: '什么是剧情节奏？',
      explain: '剧情节奏决定故事推进的快慢，包括情节铺垫、人物互动和事件发展的速度。',
      sceneLabel: '推荐建议',
      scene: '如果你喜欢慢慢培养感情，可以选择『慢热』；如果不确定，推荐『适中』。',
      exampleLabel: '简单示例',
      example: '同样是两个人初次见面，慢热模式会更注重试探与细节，紧凑模式则可能更快引出新的剧情事件。'
    },
    {
      key: 'detail-level',
      name: '描写细腻程度',
      icon: 'fa-solid fa-sparkles',
      helpTitle: '什么是描写细腻程度？',
      explain: '这个设置决定故事描写的丰富程度，主要影响人物动作、神态、环境氛围和情绪细节。',
      exampleLabel: '使用示例',
      exampleItems: [
        { label: '简洁', text: '他看了你一眼，轻声问：『你还好吗？』' },
        { label: '细腻', text: '他停下脚步，目光在你脸上停留片刻，原本想说的话到了嘴边，却只化作一句轻声的询问：『你还好吗？』' }
      ],
      sceneLabel: '推荐设置',
      scene: '初次使用推荐 60%，可以兼顾故事细节与阅读流畅度。'
    },
    {
      key: 'character-interaction',
      name: '角色互动方式',
      icon: 'fa-solid fa-comments',
      helpTitle: '什么是角色互动方式？',
      explain: '角色互动方式决定故事中角色与你互动时的整体倾向，例如表达情感的方式、主动程度和人物之间的交流氛围。',
      exampleLabel: '使用示例',
      exampleIntro: '同样是用户角色准备离开：',
      exampleItems: [
        { label: '温柔细腻', text: '角色轻声询问是否需要陪伴。' },
        { label: '自然真实', text: '角色根据自身性格和当前关系作出合理反应。' },
        { label: '主动推进', text: '角色可能主动提出新的行动或安排。' },
        { label: '情感拉扯', text: '角色可能想挽留，却因为复杂情绪而犹豫。' }
      ],
      sceneLabel: '推荐设置',
      scene: '初次使用推荐『自然真实』，让角色保持独立人格和自然的互动表现。'
    }
  ];

  var PROMPT_MODULES_HELP_ITEM = {
    key: 'prompt-modules',
    name: '提示词模块',
    helpTitle: '什么是提示词模块？',
    explain: '提示词模块是一组独立的创作规则。你可以把角色行为、叙事风格、剧情推进等要求分别放入不同模块，方便单独调整。',
    exampleLabel: '使用示例',
    example: '如果你希望角色保持原有性格，可以将相关要求放在『角色行为约束』模块中。',
    sceneLabel: '推荐建议',
    scene: '建议将不同用途的规则分开管理，避免所有要求混在一起。',
    exampleFirst: true,
    extraSections: [
      {
        title: '如何调整模块顺序？',
        blocks: [
          {
            label: '简单解释',
            text: '模块顺序决定同一提示词区域内各模块的排列顺序。你可以按照自己的创作需求自由调整。'
          },
          {
            label: '推荐顺序',
            orderedList: [
              '核心叙事规则',
              '角色行为约束',
              '文风与语言表达',
              '剧情推进规则',
              '回复格式'
            ]
          },
          {
            label: '提醒',
            text: '排序不代表规则一定会更有效。实际效果还会受到模型、上下文位置及其他规则的影响。'
          }
        ]
      }
    ]
  };

  function defaultEscapeHtml(str) {
    return String(str == null ? '' : str).replace(/[&<>"']/g, function(ch) {
      return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch];
    });
  }

  function getDetailLevelDynamicDesc(val) {
    var num = Number(val);
    if (!Number.isFinite(num)) num = 60;
    if (num <= 30) {
      return '简洁描写。以人物行动和对话为主，减少环境与心理描写。';
    }
    if (num <= 65) {
      return '均衡描写。兼顾对话、动作、环境和情绪，保持自然流畅。';
    }
    return '细腻描写。增加人物神态、动作细节、环境氛围与情绪变化的刻画。';
  }

  function resolveInitialNarrativeStyle(store, presetRecord) {
    if (store && typeof store.getZhiyuPresetNarrativeStyle === 'function') {
      return store.getZhiyuPresetNarrativeStyle(presetRecord);
    }
    var raw = presetRecord && presetRecord.simpleConfig && presetRecord.simpleConfig.narrativeStyle
      ? String(presetRecord.simpleConfig.narrativeStyle).trim()
      : '';
    for (var i = 0; i < NARRATIVE_STYLE_OPTIONS.length; i++) {
      if (NARRATIVE_STYLE_OPTIONS[i].value === raw) return raw;
    }
    return 'delicate';
  }

  function resolveInitialStoryPacing(store, presetRecord) {
    if (store && typeof store.getZhiyuPresetStoryPacing === 'function') {
      return store.getZhiyuPresetStoryPacing(presetRecord);
    }
    var raw = presetRecord && presetRecord.simpleConfig && presetRecord.simpleConfig.storyPacing
      ? String(presetRecord.simpleConfig.storyPacing).trim()
      : '';
    for (var i = 0; i < STORY_PACING_OPTIONS.length; i++) {
      if (STORY_PACING_OPTIONS[i].value === raw) return raw;
    }
    return 'balanced';
  }

  function resolveInitialDetailLevel(store, presetRecord) {
    if (store && typeof store.getZhiyuPresetDetailLevel === 'function') {
      return store.getZhiyuPresetDetailLevel(presetRecord);
    }
    var raw = presetRecord && presetRecord.simpleConfig && Object.prototype.hasOwnProperty.call(presetRecord.simpleConfig, 'detailLevel')
      ? presetRecord.simpleConfig.detailLevel
      : null;
    if (raw === null || raw === undefined || raw === '') return 60;
    var num = Number(raw);
    if (!Number.isFinite(num)) return 60;
    if (num < 0) num = 0;
    if (num > 100) num = 100;
    return Math.round(num);
  }

  function resolveInitialInteractionStyle(store, presetRecord) {
    if (store && typeof store.getZhiyuPresetInteractionStyle === 'function') {
      return store.getZhiyuPresetInteractionStyle(presetRecord);
    }
    var raw = presetRecord && presetRecord.simpleConfig && presetRecord.simpleConfig.interactionStyle
      ? String(presetRecord.simpleConfig.interactionStyle).trim()
      : '';
    for (var i = 0; i < INTERACTION_STYLE_OPTIONS.length; i++) {
      if (INTERACTION_STYLE_OPTIONS[i].value === raw) return raw;
    }
    return 'natural';
  }

  function renderSubViewShellHtml(cfg) {
    var esc = (cfg && typeof cfg.escapeHtml === 'function') ? cfg.escapeHtml : defaultEscapeHtml;
    var titleText = String((cfg && cfg.title) || '编辑预设');
    var subtitleText = String((cfg && cfg.subtitle) || '自定义预设');
    var backBtnId = String((cfg && cfg.backBtnId) || 'aiw-zhiyu-preset-editor-back');
    var backLabel = String((cfg && cfg.backLabel) || '返回');
    var wrapId = String((cfg && cfg.wrapId) || 'aiw-zhiyu-preset-editor-wrap');
    var loadingText = String((cfg && cfg.loadingText) || '正在加载预设内容…');

    return (
      '<div class="aiw-st-topbar">' +
        '<button type="button" class="aiw-circle-btn" id="' + esc(backBtnId) + '" title="' + esc(backLabel) + '" aria-label="' + esc(backLabel) + '">' +
          '<i class="fa-solid fa-arrow-left"></i>' +
        '</button>' +
        '<div style="flex:1;min-width:0;display:flex;flex-direction:column;align-items:center;justify-content:center;text-align:center;">' +
          '<div class="aiw-st-topbar-title" style="flex:unset;width:100%;font-size:15.5px;">' + esc(titleText) + '</div>' +
          '<div id="aiw-zhiyu-preset-topbar-subtitle" style="font-size:11.5px;color:var(--aiw-hint);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;max-width:100%;margin-top:2px;">' + esc(subtitleText) + '</div>' +
        '</div>' +
        '<div class="aiw-st-topbar-spacer"></div>' +
      '</div>' +
      '<div class="aiw-st-scroll">' +
        '<div id="' + esc(wrapId) + '">' +
          '<div class="aiw-st-card aiw-st-pad aiw-dream-preset-center-empty">' +
            '<div class="aiw-dream-preset-center-slogan">' + esc(loadingText) + '</div>' +
          '</div>' +
        '</div>' +
      '</div>'
    );
  }

  function openPresetEditorHelpModal(bridge, groupItem) {
    if (!bridge || !groupItem) return;
    var esc = typeof bridge.escapeHtml === 'function' ? bridge.escapeHtml : defaultEscapeHtml;
    var modalTitle = groupItem.helpTitle || groupItem.name;
    var secondLabel = groupItem.sceneLabel || '推荐使用场景';
    var exampleBlockHtml = '';
    if (Array.isArray(groupItem.exampleItems) && groupItem.exampleItems.length > 0) {
      var introHtml = groupItem.exampleIntro
        ? '<p class="aiw-dream-preset-help-text aiw-dream-preset-help-example-intro">' + esc(groupItem.exampleIntro) + '</p>'
        : '';
      exampleBlockHtml =
        '<div class="aiw-dream-preset-help-block">' +
          '<div class="aiw-dream-preset-help-label">' + esc(groupItem.exampleLabel || '使用示例') + '</div>' +
          introHtml +
          '<div class="aiw-dream-preset-help-example-list">' +
            groupItem.exampleItems.map(function(ex) {
              return (
                '<div class="aiw-dream-preset-help-example-item">' +
                  '<div class="aiw-dream-preset-help-example-tag">' + esc(ex.label) + '：</div>' +
                  '<p class="aiw-dream-preset-help-text">' + esc(ex.text) + '</p>' +
                '</div>'
              );
            }).join('') +
          '</div>' +
        '</div>';
    } else if (groupItem.example) {
      exampleBlockHtml =
        '<div class="aiw-dream-preset-help-block">' +
          '<div class="aiw-dream-preset-help-label">' + esc(groupItem.exampleLabel || '简单示例') + '</div>' +
          '<p class="aiw-dream-preset-help-text">' + esc(groupItem.example) + '</p>' +
        '</div>';
    }
    var sceneBlockHtml =
      '<div class="aiw-dream-preset-help-block">' +
        '<div class="aiw-dream-preset-help-label">' + esc(secondLabel) + '</div>' +
        '<p class="aiw-dream-preset-help-text">' + esc(groupItem.scene) + '</p>' +
      '</div>';
    var blocksOrderHtml = (groupItem.exampleFirst || (Array.isArray(groupItem.exampleItems) && groupItem.exampleItems.length > 0))
      ? (exampleBlockHtml + sceneBlockHtml)
      : (sceneBlockHtml + exampleBlockHtml);
    var extraSectionsHtml = '';
    if (Array.isArray(groupItem.extraSections) && groupItem.extraSections.length > 0) {
      extraSectionsHtml = groupItem.extraSections.map(function(sec) {
        var secTitleHtml = sec.title
          ? '<div class="aiw-dream-preset-help-section-title">' + esc(sec.title) + '</div>'
          : '';
        var secBlocksHtml = Array.isArray(sec.blocks)
          ? sec.blocks.map(function(blk) {
              var bodyInner = '';
              if (Array.isArray(blk.orderedList) && blk.orderedList.length > 0) {
                bodyInner =
                  '<ol class="aiw-dream-preset-help-order-list">' +
                    blk.orderedList.map(function(entry) {
                      return '<li>' + esc(entry) + '</li>';
                    }).join('') +
                  '</ol>';
              } else if (blk.text) {
                bodyInner = '<p class="aiw-dream-preset-help-text">' + esc(blk.text) + '</p>';
              }
              return (
                '<div class="aiw-dream-preset-help-block">' +
                  (blk.label ? '<div class="aiw-dream-preset-help-label">' + esc(blk.label) + '</div>' : '') +
                  bodyInner +
                '</div>'
              );
            }).join('')
          : '';
        return (
          '<div class="aiw-dream-preset-help-divider" aria-hidden="true"></div>' +
          secTitleHtml +
          secBlocksHtml
        );
      }).join('');
    }
    var helpBodyHtml =
      '<div class="aiw-dream-preset-help-body">' +
        '<div class="aiw-dream-preset-help-block">' +
          '<div class="aiw-dream-preset-help-label">简单解释</div>' +
          '<p class="aiw-dream-preset-help-text">' + esc(groupItem.explain) + '</p>' +
        '</div>' +
        blocksOrderHtml +
        extraSectionsHtml +
      '</div>';
    var helpFooterHtml =
      '<button type="button" class="aiw-st-btn-primary aiw-st-btn-sm aiw-dream-preset-help-close-btn" id="aiw-dream-preset-help-close">关闭</button>';
    var modal = bridge.showCustomModal(modalTitle, helpBodyHtml, helpFooterHtml);
    if (!modal) return;
    var closeBtn = modal.querySelector('#aiw-dream-preset-help-close');
    if (closeBtn) {
      closeBtn.addEventListener('click', function() {
        bridge.closeModalOverlay();
      });
    }
  }

  function openPromptContentHelpModal(bridge, isEditMode) {
    if (!bridge) return;
    var editReminderHtml = isEditMode
      ? (
        '<div class="aiw-dream-preset-help-block">' +
          '<div class="aiw-dream-preset-help-label">修改提醒</div>' +
          '<p class="aiw-dream-preset-help-text">修改提示词可能改变故事的叙事效果。建议每次只调整少量规则，方便观察变化。</p>' +
        '</div>'
      )
      : '';
    var helpBodyHtml =
      '<div class="aiw-dream-preset-help-body">' +
        '<div class="aiw-dream-preset-help-block">' +
          '<div class="aiw-dream-preset-help-label">简单解释</div>' +
          '<p class="aiw-dream-preset-help-text">提示词是你希望 AI 在创作故事时遵循的规则。你可以描述角色行为、语言风格、剧情推进方式等要求。</p>' +
        '</div>' +
        '<div class="aiw-dream-preset-help-block">' +
          '<div class="aiw-dream-preset-help-label">参考示例</div>' +
          '<p class="aiw-dream-preset-help-text">请保持角色性格与既有故事设定一致。通过自然的动作、对话和神态展现人物情绪，避免突然改变角色的行为逻辑。</p>' +
        '</div>' +
        '<div class="aiw-dream-preset-help-block">' +
          '<div class="aiw-dream-preset-help-label">编写建议</div>' +
          '<p class="aiw-dream-preset-help-text">尽量使用清晰、具体的语言。一个模块集中描述一种类型的规则，避免重复或互相矛盾的要求。</p>' +
        '</div>' +
        editReminderHtml +
      '</div>';
    var helpFooterHtml =
      '<button type="button" class="aiw-st-btn-primary aiw-st-btn-sm aiw-dream-preset-help-close-btn" id="aiw-dream-preset-help-close">关闭</button>';
    var modal = bridge.showCustomModal('如何编写提示词？', helpBodyHtml, helpFooterHtml);
    if (!modal) return;
    var closeBtn = modal.querySelector('#aiw-dream-preset-help-close');
    if (closeBtn) {
      closeBtn.addEventListener('click', function() {
        bridge.closeModalOverlay();
      });
    }
  }

  function bindPromptModuleForm(containerEl, bridge, cfg) {
    if (!containerEl) return null;
    var esc = (bridge && typeof bridge.escapeHtml === 'function') ? bridge.escapeHtml : defaultEscapeHtml;
    var formOpts = cfg && typeof cfg === 'object' ? cfg : {};
    var initName = String(formOpts.initialName == null ? '' : formOpts.initialName).slice(0, 30);
    var initDesc = String(formOpts.initialDescription == null ? '' : formOpts.initialDescription).slice(0, 150);
    var initContent = String(formOpts.initialContent == null ? '' : formOpts.initialContent).slice(0, 10000);
    var submitLabel = String(formOpts.submitLabel || '创建模块');
    var submittingLabel = String(formOpts.submittingLabel || '保存中…');
    var isEditMode = !!formOpts.isEditMode;

    containerEl.innerHTML =
      '<form class="aiw-dream-preset-create-form aiw-dream-preset-module-create-form" id="aiw-dream-preset-module-form" novalidate>' +
        '<div class="aiw-st-card aiw-st-pad aiw-dream-preset-form-card">' +
          '<div class="aiw-dream-preset-field">' +
            '<div class="aiw-dream-preset-label-row">' +
              '<label class="aiw-dream-preset-label" for="aiw-dream-module-name-input">' +
                '模块名称 <span class="aiw-dream-preset-required" aria-hidden="true">*</span>' +
              '</label>' +
              '<span class="aiw-dream-preset-counter" id="aiw-dream-module-name-count">' + initName.length + ' / 30</span>' +
            '</div>' +
            '<input type="text" class="aiw-field-input aiw-dream-preset-input" id="aiw-dream-module-name-input" maxlength="30" autocomplete="off" placeholder="例如：人物情感描写" value="' + esc(initName) + '" />' +
            '<div class="aiw-dream-preset-error" id="aiw-dream-module-name-error" role="alert" hidden></div>' +
          '</div>' +
          '<div class="aiw-dream-preset-field">' +
            '<div class="aiw-dream-preset-label-row">' +
              '<label class="aiw-dream-preset-label" for="aiw-dream-module-desc-input">' +
                '模块说明 <span class="aiw-dream-preset-optional">选填</span>' +
              '</label>' +
              '<span class="aiw-dream-preset-counter" id="aiw-dream-module-desc-count">' + initDesc.length + ' / 150</span>' +
            '</div>' +
            '<textarea class="aiw-field-input aiw-dream-preset-textarea aiw-dream-module-desc-textarea" id="aiw-dream-module-desc-input" maxlength="150" rows="3" placeholder="简单介绍这个模块的作用">' + esc(initDesc) + '</textarea>' +
          '</div>' +
          '<div class="aiw-dream-preset-field">' +
            '<div class="aiw-dream-preset-label-row">' +
              '<label class="aiw-dream-preset-label" for="aiw-dream-module-content-input">' +
                '提示词内容 <span class="aiw-dream-preset-required" aria-hidden="true">*</span>' +
              '</label>' +
              '<button type="button" class="aiw-dream-preset-help-btn" id="aiw-dream-module-content-help-btn" title="查看「如何编写提示词？」" aria-label="查看如何编写提示词帮助说明">' +
                '<span class="aiw-dream-preset-help-badge" aria-hidden="true">?</span>' +
              '</button>' +
            '</div>' +
            '<textarea class="aiw-field-input aiw-dream-preset-textarea aiw-dream-module-content-textarea" id="aiw-dream-module-content-input" maxlength="10000" rows="8" placeholder="在这里写下希望 AI 遵循的创作规则……">' + esc(initContent) + '</textarea>' +
            '<div class="aiw-dream-module-content-foot">' +
              '<div class="aiw-dream-preset-error" id="aiw-dream-module-content-error" role="alert" hidden></div>' +
              '<span class="aiw-dream-preset-counter aiw-dream-module-content-counter" id="aiw-dream-module-content-count">' + initContent.length + ' / 10000</span>' +
            '</div>' +
          '</div>' +
          '<div class="aiw-dream-preset-form-error" id="aiw-dream-module-form-error" role="alert" hidden></div>' +
        '</div>' +
        '<div class="aiw-dream-preset-submit-wrap">' +
          '<button type="submit" class="aiw-dream-preset-submit-btn" id="aiw-dream-module-submit-btn">' + esc(submitLabel) + '</button>' +
        '</div>' +
      '</form>';

    var formEl = containerEl.querySelector('#aiw-dream-preset-module-form');
    var nameInput = containerEl.querySelector('#aiw-dream-module-name-input');
    var descInput = containerEl.querySelector('#aiw-dream-module-desc-input');
    var contentInput = containerEl.querySelector('#aiw-dream-module-content-input');
    var nameCountEl = containerEl.querySelector('#aiw-dream-module-name-count');
    var descCountEl = containerEl.querySelector('#aiw-dream-module-desc-count');
    var contentCountEl = containerEl.querySelector('#aiw-dream-module-content-count');
    var nameErrEl = containerEl.querySelector('#aiw-dream-module-name-error');
    var contentErrEl = containerEl.querySelector('#aiw-dream-module-content-error');
    var formErrEl = containerEl.querySelector('#aiw-dream-module-form-error');
    var contentHelpBtn = containerEl.querySelector('#aiw-dream-module-content-help-btn');
    var submitBtn = containerEl.querySelector('#aiw-dream-module-submit-btn');

    var baselineName = initName;
    var baselineDesc = initDesc;
    var baselineContent = initContent;
    var isSubmitting = false;

    function updateCounters() {
      if (nameInput && nameCountEl) {
        nameCountEl.textContent = String(nameInput.value || '').length + ' / 30';
      }
      if (descInput && descCountEl) {
        descCountEl.textContent = String(descInput.value || '').length + ' / 150';
      }
      if (contentInput && contentCountEl) {
        contentCountEl.textContent = String(contentInput.value || '').length + ' / 10000';
      }
    }

    function setFieldError(inputEl, errEl, msg) {
      if (inputEl) inputEl.classList.toggle('is-invalid', !!msg);
      if (errEl) {
        errEl.textContent = msg || '';
        errEl.hidden = !msg;
      }
    }

    function setFormError(msg) {
      if (!formErrEl) return;
      formErrEl.textContent = msg || '';
      formErrEl.hidden = !msg;
    }

    if (nameInput) {
      nameInput.addEventListener('input', function() {
        if (nameInput.value.length > 30) nameInput.value = nameInput.value.slice(0, 30);
        updateCounters();
        if (String(nameInput.value || '').trim()) {
          setFieldError(nameInput, nameErrEl, '');
        }
        setFormError('');
      });
    }
    if (descInput) {
      descInput.addEventListener('input', function() {
        if (descInput.value.length > 150) descInput.value = descInput.value.slice(0, 150);
        updateCounters();
        setFormError('');
      });
    }
    if (contentInput) {
      contentInput.addEventListener('input', function() {
        if (contentInput.value.length > 10000) contentInput.value = contentInput.value.slice(0, 10000);
        updateCounters();
        if (String(contentInput.value || '').trim()) {
          setFieldError(contentInput, contentErrEl, '');
        }
        setFormError('');
      });
    }

    if (contentHelpBtn) {
      contentHelpBtn.addEventListener('click', function() {
        openPromptContentHelpModal(bridge, isEditMode);
      });
    }

    var controller = {
      hasUnsavedChanges: function() {
        var nVal = nameInput ? String(nameInput.value || '') : '';
        var dVal = descInput ? String(descInput.value || '') : '';
        var cVal = contentInput ? String(contentInput.value || '') : '';
        return nVal !== baselineName || dVal !== baselineDesc || cVal !== baselineContent;
      },
      isSubmitting: function() {
        return isSubmitting;
      },
      markClean: function(n, d, c) {
        baselineName = String(n == null ? (nameInput ? nameInput.value : '') : n);
        baselineDesc = String(d == null ? (descInput ? descInput.value : '') : d);
        baselineContent = String(c == null ? (contentInput ? contentInput.value : '') : c);
      }
    };

    if (formEl) {
      formEl.addEventListener('submit', async function(ev) {
        ev.preventDefault();
        if (isSubmitting) return;
        var rawName = nameInput ? String(nameInput.value || '') : '';
        var cleanName = rawName.trim();
        var rawDesc = descInput ? String(descInput.value || '') : '';
        var cleanDesc = rawDesc.trim();
        var rawContent = contentInput ? String(contentInput.value || '') : '';

        var hasError = false;
        var firstInvalidEl = null;

        if (!cleanName) {
          setFieldError(nameInput, nameErrEl, '请输入模块名称');
          hasError = true;
          firstInvalidEl = firstInvalidEl || nameInput;
        } else if (cleanName.length > 30) {
          setFieldError(nameInput, nameErrEl, '模块名称最多 30 个字符');
          hasError = true;
          firstInvalidEl = firstInvalidEl || nameInput;
        } else {
          setFieldError(nameInput, nameErrEl, '');
        }

        if (!rawContent.trim()) {
          setFieldError(contentInput, contentErrEl, '请输入提示词内容');
          hasError = true;
          firstInvalidEl = firstInvalidEl || contentInput;
        } else if (rawContent.length > 10000) {
          setFieldError(contentInput, contentErrEl, '提示词内容最多 10000 个字符');
          hasError = true;
          firstInvalidEl = firstInvalidEl || contentInput;
        } else {
          setFieldError(contentInput, contentErrEl, '');
        }

        if (cleanDesc.length > 150) {
          setFormError('模块说明最多 150 个字符');
          hasError = true;
          firstInvalidEl = firstInvalidEl || descInput;
        } else {
          setFormError('');
        }

        if (hasError) {
          if (firstInvalidEl && typeof firstInvalidEl.focus === 'function') {
            firstInvalidEl.focus();
          }
          return;
        }

        if (typeof formOpts.onSubmit !== 'function') return;

        isSubmitting = true;
        if (submitBtn) {
          submitBtn.disabled = true;
          submitBtn.textContent = submittingLabel;
        }
        try {
          await formOpts.onSubmit({
            name: cleanName,
            description: cleanDesc,
            content: rawContent
          }, controller);
        } catch (submitErr) {
          setFormError(String((submitErr && submitErr.message) || '保存失败，请稍后重试'));
          isSubmitting = false;
          if (submitBtn) {
            submitBtn.disabled = false;
            submitBtn.textContent = submitLabel;
          }
        }
      });
    }

    return controller;
  }

  // ===== 视图 A：知屿预设内容编辑器（简单模式 + 高级模式） =====
  function renderEditorViewHtml(options) {
    var opts = options && typeof options === 'object' ? options : {};
    return renderSubViewShellHtml({
      title: '编辑预设',
      subtitle: opts.presetName || '自定义预设',
      backBtnId: 'aiw-zhiyu-preset-editor-back',
      backLabel: '返回预设详情',
      wrapId: 'aiw-zhiyu-preset-editor-wrap',
      loadingText: '正在加载预设内容…',
      escapeHtml: opts.escapeHtml
    });
  }

  function mountEditorView(layer, bridge) {
    if (!layer || !bridge) return;
    var esc = typeof bridge.escapeHtml === 'function' ? bridge.escapeHtml : defaultEscapeHtml;
    var store = typeof bridge.getStorage === 'function' ? bridge.getStorage() : global.AiWorkspaceStorage;
    var editorWrapEl = layer.querySelector('#aiw-zhiyu-preset-editor-wrap');
    var editorSubtitleEl = layer.querySelector('#aiw-zhiyu-preset-topbar-subtitle');
    var backBtn = layer.querySelector('#aiw-zhiyu-preset-editor-back');
    var editorBuiltinId = (store && store.BUILTIN_ZHIYU_PROMPT_PRESET_ID) || 'builtin_default_zhiyu_preset';
    var targetEditorId = String(bridge.getPresetId ? bridge.getPresetId() : '').trim();
    var reqEpoch = typeof bridge.getEpoch === 'function' ? bridge.getEpoch() : 0;

    var presetEditorDirtyChecker = null;
    var activeDragCleanup = null;

    function isStillActive() {
      if (typeof bridge.isActive === 'function' && !bridge.isActive(reqEpoch, 'zhiyu-preset-editor')) {
        return false;
      }
      return !!layer.querySelector('#aiw-zhiyu-preset-editor-wrap');
    }

    function cleanupEditor() {
      if (typeof activeDragCleanup === 'function') {
        try { activeDragCleanup(true); } catch (_err) {}
        activeDragCleanup = null;
      }
    }

    if (typeof bridge.registerCleanup === 'function') {
      bridge.registerCleanup(cleanupEditor);
    }

    function runWithDiscardConfirmIfDirty(onProceed) {
      if (typeof presetEditorDirtyChecker === 'function' && presetEditorDirtyChecker()) {
        bridge.showConfirmModal(
          '放弃未保存的修改？',
          '当前简单模式有未保存的设置更改，离开后这些修改将不会保留。',
          '放弃并离开',
          true,
          function() {
            cleanupEditor();
            if (typeof onProceed === 'function') onProceed();
          }
        );
        return;
      }
      cleanupEditor();
      if (typeof onProceed === 'function') onProceed();
    }

    if (backBtn) {
      backBtn.addEventListener('click', function() {
        runWithDiscardConfirmIfDirty(function() {
          bridge.popView();
        });
      });
    }

    function renderPresetEditorUnavailable(messageText, showRetry) {
      if (!editorWrapEl) return;
      presetEditorDirtyChecker = null;
      editorWrapEl.innerHTML =
        '<div class="aiw-st-card aiw-st-pad aiw-dream-preset-center-empty" role="alert">' +
          '<span class="aiw-dream-preset-center-icon" aria-hidden="true"><i class="fa-solid fa-circle-exclamation"></i></span>' +
          '<div class="aiw-dream-preset-center-slogan">' + esc(messageText || '该预设暂不支持编辑') + '</div>' +
          (showRetry
            ? '<button type="button" class="aiw-st-btn-secondary" id="aiw-zhiyu-preset-editor-retry-btn">重新加载</button>'
            : '') +
        '</div>';
      if (showRetry) {
        var retryBtn = editorWrapEl.querySelector('#aiw-zhiyu-preset-editor-retry-btn');
        if (retryBtn) {
          retryBtn.addEventListener('click', function() {
            loadPresetForEditor();
          });
        }
      }
    }

    function mountPresetEditorUI(presetRecord) {
      if (!editorWrapEl || !isStillActive()) return;
      if (!presetRecord || presetRecord.type === 'builtin' || presetRecord.isBuiltin === true || presetRecord.id === editorBuiltinId) {
        renderPresetEditorUnavailable('内置的默认知屿预设暂不支持编辑', false);
        return;
      }

      var activePresetRecord = presetRecord;
      var selectedNarrativeStyle = resolveInitialNarrativeStyle(store, activePresetRecord);
      var selectedStoryPacing = resolveInitialStoryPacing(store, activePresetRecord);
      var selectedDetailLevel = resolveInitialDetailLevel(store, activePresetRecord);
      var selectedInteractionStyle = resolveInitialInteractionStyle(store, activePresetRecord);
      var savedNarrativeStyle = selectedNarrativeStyle;
      var savedStoryPacing = selectedStoryPacing;
      var savedDetailLevel = selectedDetailLevel;
      var savedInteractionStyle = selectedInteractionStyle;
      var isSavingSimpleSettings = false;

      presetEditorDirtyChecker = function() {
        return (
          selectedNarrativeStyle !== savedNarrativeStyle ||
          selectedStoryPacing !== savedStoryPacing ||
          selectedDetailLevel !== savedDetailLevel ||
          selectedInteractionStyle !== savedInteractionStyle
        );
      };

      if (editorSubtitleEl) {
        editorSubtitleEl.textContent = String(activePresetRecord.name || '自定义预设');
      }

      function renderSimpleRadioCardsHtml(optionsList, currentValue, groupAriaLabel, dataAttrName) {
        return (
          '<div class="aiw-dream-preset-style-list" role="radiogroup" aria-label="' + esc(groupAriaLabel) + '">' +
            optionsList.map(function(opt) {
              var isSelected = opt.value === currentValue;
              return (
                '<button type="button" class="aiw-dream-preset-style-card' + (isSelected ? ' is-selected' : '') + '" ' + dataAttrName + '="' + esc(opt.value) + '" role="radio" aria-checked="' + (isSelected ? 'true' : 'false') + '">' +
                  '<div class="aiw-dream-preset-style-card-top">' +
                    '<div class="aiw-dream-preset-style-card-title-wrap">' +
                      '<span class="aiw-dream-preset-style-emoji" aria-hidden="true">' + esc(opt.emoji) + '</span>' +
                      '<span class="aiw-dream-preset-style-title">' + esc(opt.label) + '</span>' +
                    '</div>' +
                    '<span class="aiw-dream-preset-style-radio" aria-hidden="true"></span>' +
                  '</div>' +
                  '<p class="aiw-dream-preset-style-desc">' + esc(opt.desc) + '</p>' +
                  '<p class="aiw-dream-preset-style-suitable">' + esc(opt.suitable) + '</p>' +
                '</button>'
              );
            }).join('') +
          '</div>'
        );
      }

      function renderDetailLevelSliderHtml(currentLevel) {
        var safeVal = Math.max(0, Math.min(100, Math.round(Number(currentLevel) || 0)));
        return (
          '<div class="aiw-dream-preset-detail-wrap">' +
            '<div class="aiw-dream-preset-detail-row">' +
              '<input type="range" class="aiw-range-slider aiw-dream-preset-detail-slider" id="aiw-dream-preset-detail-slider" min="0" max="100" step="5" value="' + safeVal + '" aria-label="描写细腻程度" style="--aiw-slider-pct:' + safeVal + '%;">' +
              '<span class="aiw-dream-preset-detail-value" id="aiw-dream-preset-detail-value">' + safeVal + '%</span>' +
            '</div>' +
            '<div class="aiw-dream-preset-detail-scale" aria-hidden="true">' +
              '<span>0：简洁</span>' +
              '<span>50：均衡</span>' +
              '<span>100：细腻</span>' +
            '</div>' +
            '<div class="aiw-dream-preset-detail-desc" id="aiw-dream-preset-detail-desc">' + esc(getDetailLevelDynamicDesc(safeVal)) + '</div>' +
          '</div>'
        );
      }

      var groupsHtml = SIMPLE_MODE_GROUPS.map(function(item) {
        var groupBodyHtml = '';
        if (item.key === 'narrative-style') {
          groupBodyHtml = renderSimpleRadioCardsHtml(NARRATIVE_STYLE_OPTIONS, selectedNarrativeStyle, '叙事风格', 'data-narrative-style');
        } else if (item.key === 'story-pacing') {
          groupBodyHtml = renderSimpleRadioCardsHtml(STORY_PACING_OPTIONS, selectedStoryPacing, '剧情节奏', 'data-story-pacing');
        } else if (item.key === 'detail-level') {
          groupBodyHtml = renderDetailLevelSliderHtml(selectedDetailLevel);
        } else if (item.key === 'character-interaction') {
          groupBodyHtml = renderSimpleRadioCardsHtml(INTERACTION_STYLE_OPTIONS, selectedInteractionStyle, '角色互动方式', 'data-interaction-style');
        }
        return (
          '<div class="aiw-st-card aiw-dream-preset-editor-group-card">' +
            '<div class="aiw-dream-preset-editor-group-header">' +
              '<div class="aiw-dream-preset-editor-group-title-wrap">' +
                '<span class="aiw-dream-preset-editor-group-icon" aria-hidden="true"><i class="' + esc(item.icon) + '"></i></span>' +
                '<span class="aiw-dream-preset-editor-group-title">' + esc(item.name) + '</span>' +
              '</div>' +
              '<button type="button" class="aiw-dream-preset-help-btn" data-preset-help-key="' + esc(item.key) + '" title="查看「' + esc(item.name) + '」说明" aria-label="查看「' + esc(item.name) + '」帮助说明">' +
                '<span class="aiw-dream-preset-help-badge" aria-hidden="true">?</span>' +
              '</button>' +
            '</div>' +
            groupBodyHtml +
          '</div>'
        );
      }).join('');

      var initialEditorMode = (typeof bridge.getInitialMode === 'function' && bridge.getInitialMode() === 'advanced')
        ? 'advanced'
        : 'simple';
      var advancedModulesList = (store && typeof store.getZhiyuPromptPresetModules === 'function')
        ? store.getZhiyuPromptPresetModules(activePresetRecord)
        : [];
      var lastSavedModuleIds = advancedModulesList.map(function(m) { return m.id; });
      var reorderSaveChain = Promise.resolve();
      var suppressModuleCardClickUntil = 0;
      var advancedModulesLoaded = !!(
        activePresetRecord.advancedConfig &&
        activePresetRecord.advancedConfig.modulesInitialized === true &&
        Array.isArray(activePresetRecord.advancedConfig.modules)
      );
      var advancedModulesInitPromise = null;

      editorWrapEl.innerHTML =
        '<div class="aiw-dream-preset-mode-bar" role="tablist" aria-label="预设编辑模式切换">' +
          '<button type="button" class="aiw-dream-preset-mode-tab' + (initialEditorMode === 'simple' ? ' is-active' : '') + '" data-preset-editor-mode="simple" role="tab" aria-selected="' + (initialEditorMode === 'simple' ? 'true' : 'false') + '">简单模式</button>' +
          '<button type="button" class="aiw-dream-preset-mode-tab' + (initialEditorMode === 'advanced' ? ' is-active' : '') + '" data-preset-editor-mode="advanced" role="tab" aria-selected="' + (initialEditorMode === 'advanced' ? 'true' : 'false') + '">高级模式</button>' +
        '</div>' +
        '<div class="aiw-dream-preset-editor-panel" id="aiw-dream-preset-editor-simple-panel" role="tabpanel"' + (initialEditorMode === 'advanced' ? ' hidden' : '') + '>' +
          '<div class="aiw-dream-preset-editor-group-list">' +
            groupsHtml +
          '</div>' +
          '<div class="aiw-dream-preset-editor-save-wrap">' +
            '<button type="button" class="aiw-dream-preset-submit-btn" id="aiw-dream-preset-editor-save-btn">保存设置</button>' +
          '</div>' +
        '</div>' +
        '<div class="aiw-dream-preset-editor-panel" id="aiw-dream-preset-editor-advanced-panel" role="tabpanel"' + (initialEditorMode === 'simple' ? ' hidden' : '') + '>' +
          '<div class="aiw-st-card aiw-dream-preset-module-header-card">' +
            '<div class="aiw-dream-preset-editor-group-header">' +
              '<div class="aiw-dream-preset-editor-group-title-wrap">' +
                '<span class="aiw-dream-preset-editor-group-icon" aria-hidden="true"><i class="fa-solid fa-layer-group"></i></span>' +
                '<span class="aiw-dream-preset-editor-group-title">提示词模块</span>' +
              '</div>' +
              '<button type="button" class="aiw-dream-preset-help-btn" data-preset-help-key="prompt-modules" title="查看「提示词模块」说明" aria-label="查看「提示词模块」帮助说明">' +
                '<span class="aiw-dream-preset-help-badge" aria-hidden="true">?</span>' +
              '</button>' +
            '</div>' +
            '<p class="aiw-dream-preset-module-intro">将创作规则拆分为独立模块，自由组合属于你的叙事方式。</p>' +
          '</div>' +
          '<div class="aiw-dream-preset-module-list" id="aiw-dream-preset-module-list"></div>' +
          '<div class="aiw-dream-preset-create-wrap aiw-dream-preset-adv-actions">' +
            '<button type="button" class="aiw-dream-preset-create-btn" id="aiw-dream-preset-module-create-btn">' +
              '<span>＋ 新建提示词模块</span>' +
            '</button>' +
            '<button type="button" class="aiw-dream-preset-preview-trigger-btn" id="aiw-dream-preset-final-preview-btn">' +
              '<i class="fa-regular fa-eye" aria-hidden="true"></i>' +
              '<span>预览最终提示词</span>' +
            '</button>' +
          '</div>' +
        '</div>';

      var modeTabBtns = editorWrapEl.querySelectorAll('[data-preset-editor-mode]');
      var simplePanel = editorWrapEl.querySelector('#aiw-dream-preset-editor-simple-panel');
      var advancedPanel = editorWrapEl.querySelector('#aiw-dream-preset-editor-advanced-panel');
      var styleCardBtns = editorWrapEl.querySelectorAll('[data-narrative-style]');
      var pacingCardBtns = editorWrapEl.querySelectorAll('[data-story-pacing]');
      var interactionCardBtns = editorWrapEl.querySelectorAll('[data-interaction-style]');
      var detailSliderEl = editorWrapEl.querySelector('#aiw-dream-preset-detail-slider');
      var detailValueEl = editorWrapEl.querySelector('#aiw-dream-preset-detail-value');
      var detailDescEl = editorWrapEl.querySelector('#aiw-dream-preset-detail-desc');
      var saveBtn = editorWrapEl.querySelector('#aiw-dream-preset-editor-save-btn');
      var moduleListEl = editorWrapEl.querySelector('#aiw-dream-preset-module-list');
      var createModuleBtn = editorWrapEl.querySelector('#aiw-dream-preset-module-create-btn');
      var finalPreviewBtn = editorWrapEl.querySelector('#aiw-dream-preset-final-preview-btn');

      function syncUpdatedPreset(nextPreset) {
        if (!nextPreset || typeof nextPreset !== 'object') return;
        var syncedPreset = Object.assign({}, nextPreset, {
          isActive: !!activePresetRecord.isActive
        });
        activePresetRecord = syncedPreset;
        if (typeof bridge.onPresetUpdated === 'function') {
          bridge.onPresetUpdated(syncedPreset);
        }
      }

      function renderAdvancedModulesList() {
        if (!moduleListEl) return;
        if (!Array.isArray(advancedModulesList) || advancedModulesList.length === 0) {
          moduleListEl.innerHTML =
            '<div class="aiw-st-card aiw-st-pad aiw-dream-preset-center-empty">' +
              '<div class="aiw-dream-preset-center-slogan">正在准备提示词模块…</div>' +
            '</div>';
          return;
        }
        var totalCount = advancedModulesList.length;
        moduleListEl.innerHTML = advancedModulesList.map(function(mod, idx) {
          var isEnabled = mod.enabled === true;
          var isFirst = idx === 0;
          var isLast = idx === totalCount - 1;
          var safeId = esc(mod.id);
          var safeName = esc(mod.name);
          return (
            '<div class="aiw-st-card aiw-dream-preset-module-card' + (isEnabled ? '' : ' is-disabled') + '" data-preset-module-id="' + safeId + '" role="button" tabindex="0" aria-label="查看模块「' + safeName + '」详情">' +
              '<div class="aiw-dream-preset-module-main">' +
                '<button type="button" class="aiw-dream-preset-module-drag-handle" data-preset-module-drag-handle="1" data-module-id="' + safeId + '" title="长按或拖动调整顺序" aria-label="长按或拖动调整「' + safeName + '」顺序">' +
                  '<svg viewBox="0 0 12 18" width="12" height="18" aria-hidden="true" focusable="false">' +
                    '<circle cx="3.5" cy="3.5" r="1.45" fill="currentColor"></circle>' +
                    '<circle cx="8.5" cy="3.5" r="1.45" fill="currentColor"></circle>' +
                    '<circle cx="3.5" cy="9" r="1.45" fill="currentColor"></circle>' +
                    '<circle cx="8.5" cy="9" r="1.45" fill="currentColor"></circle>' +
                    '<circle cx="3.5" cy="14.5" r="1.45" fill="currentColor"></circle>' +
                    '<circle cx="8.5" cy="14.5" r="1.45" fill="currentColor"></circle>' +
                  '</svg>' +
                '</button>' +
                '<div class="aiw-dream-preset-module-info">' +
                  '<div class="aiw-dream-preset-module-name">' + safeName + '</div>' +
                  '<div class="aiw-dream-preset-module-desc">' + esc(mod.description || '') + '</div>' +
                '</div>' +
                '<div class="aiw-dream-preset-module-controls">' +
                  '<label class="aiw-switch aiw-dream-preset-module-switch" data-module-switch-wrap="1" title="' + (isEnabled ? '关闭此模块' : '启用此模块') + '">' +
                    '<input type="checkbox" data-preset-module-toggle="' + safeId + '"' + (isEnabled ? ' checked' : '') + ' aria-label="启用或关闭「' + safeName + '」">' +
                    '<span class="aiw-switch-track"></span>' +
                  '</label>' +
                  '<span class="aiw-dream-preset-item-arrow" aria-hidden="true"><i class="fa-solid fa-chevron-right"></i></span>' +
                '</div>' +
              '</div>' +
              '<div class="aiw-dream-preset-module-footer" data-module-order-wrap="1">' +
                '<button type="button" class="aiw-dream-preset-module-order-btn" data-preset-module-move="up" data-module-id="' + safeId + '"' + (isFirst ? ' disabled' : '') + ' aria-label="上移「' + safeName + '」">' +
                  '<i class="fa-solid fa-arrow-up" aria-hidden="true"></i>' +
                  '<span>上移</span>' +
                '</button>' +
                '<button type="button" class="aiw-dream-preset-module-order-btn" data-preset-module-move="down" data-module-id="' + safeId + '"' + (isLast ? ' disabled' : '') + ' aria-label="下移「' + safeName + '」">' +
                  '<i class="fa-solid fa-arrow-down" aria-hidden="true"></i>' +
                  '<span>下移</span>' +
                '</button>' +
              '</div>' +
            '</div>'
          );
        }).join('');
      }

      function buildModulesByIdOrder(idOrderList, sourceModules) {
        var modById = {};
        for (var i = 0; i < sourceModules.length; i++) {
          modById[sourceModules[i].id] = sourceModules[i];
        }
        var ordered = [];
        var seen = {};
        for (var j = 0; j < idOrderList.length; j++) {
          var mid = String(idOrderList[j] || '').trim();
          if (mid && modById[mid] && !seen[mid]) {
            seen[mid] = true;
            ordered.push(modById[mid]);
          }
        }
        for (var k = 0; k < sourceModules.length; k++) {
          var rest = sourceModules[k];
          if (!seen[rest.id]) {
            seen[rest.id] = true;
            ordered.push(rest);
          }
        }
        return ordered;
      }

      function animateModuleListFlip(prevRects) {
        if (!moduleListEl || !prevRects) return;
        var cards = moduleListEl.querySelectorAll('[data-preset-module-id]');
        var animated = [];
        cards.forEach(function(card) {
          var id = card.getAttribute('data-preset-module-id');
          if (!id || !prevRects[id]) return;
          var nextTop = card.getBoundingClientRect().top;
          var deltaY = prevRects[id] - nextTop;
          if (Math.abs(deltaY) > 0.5) {
            card.style.transition = 'none';
            card.style.transform = 'translate3d(0, ' + deltaY + 'px, 0)';
            animated.push(card);
          }
        });
        if (animated.length === 0) return;
        void moduleListEl.offsetHeight;
        animated.forEach(function(card) {
          card.style.transition = 'transform 0.22s cubic-bezier(0.22, 1, 0.36, 1)';
          card.style.transform = 'translate3d(0, 0, 0)';
          var cleanup = function() {
            card.style.transition = '';
            card.style.transform = '';
            card.removeEventListener('transitionend', cleanup);
          };
          card.addEventListener('transitionend', cleanup);
          global.setTimeout(cleanup, 260);
        });
      }

      function persistAdvancedModuleOrder(nextModules, prevRectsForFlip) {
        if (!Array.isArray(nextModules) || nextModules.length === 0) return;
        var nextIds = nextModules.map(function(m) { return m.id; });
        advancedModulesList = nextModules.slice();
        renderAdvancedModulesList();
        if (prevRectsForFlip) {
          animateModuleListFlip(prevRectsForFlip);
        }

        if (!store || typeof store.reorderZhiyuPromptPresetModules !== 'function') {
          advancedModulesList = buildModulesByIdOrder(lastSavedModuleIds, advancedModulesList);
          renderAdvancedModulesList();
          bridge.notifyToast('本地存储模块尚未就绪，已恢复原顺序');
          return;
        }

        reorderSaveChain = reorderSaveChain.then(function() {
          return store.reorderZhiyuPromptPresetModules(activePresetRecord.id, nextIds).then(function(res) {
            if (!isStillActive()) return;
            if (res) {
              if (Array.isArray(res.modules)) {
                lastSavedModuleIds = res.modules.map(function(m) { return m.id; });
              } else {
                lastSavedModuleIds = nextIds.slice();
              }
              if (res.preset) {
                syncUpdatedPreset(res.preset);
              }
            } else {
              lastSavedModuleIds = nextIds.slice();
            }
          }).catch(function(orderErr) {
            console.warn('[ZhiyuPreset] reorder modules failed:', orderErr);
            if (!isStillActive()) return;
            advancedModulesList = buildModulesByIdOrder(lastSavedModuleIds, advancedModulesList);
            if (layer.querySelector('#aiw-dream-preset-module-list')) {
              renderAdvancedModulesList();
            }
            bridge.notifyToast(String((orderErr && orderErr.message) || '保存排序失败，已恢复原顺序'));
          });
        });
      }

      function ensureAdvancedModulesReady() {
        if (advancedModulesLoaded) {
          renderAdvancedModulesList();
          return Promise.resolve(advancedModulesList);
        }
        if (advancedModulesInitPromise) {
          return advancedModulesInitPromise;
        }
        if (!store || typeof store.ensureZhiyuPromptPresetAdvancedModules !== 'function') {
          renderAdvancedModulesList();
          return Promise.resolve([]);
        }
        renderAdvancedModulesList();
        advancedModulesInitPromise = store.ensureZhiyuPromptPresetAdvancedModules(activePresetRecord.id).then(function(res) {
          advancedModulesInitPromise = null;
          if (!isStillActive()) return [];
          if (!res) return [];
          advancedModulesLoaded = true;
          advancedModulesList = Array.isArray(res.modules) ? res.modules : [];
          lastSavedModuleIds = advancedModulesList.map(function(m) { return m.id; });
          if (res.preset) {
            syncUpdatedPreset(res.preset);
          }
          if (layer.querySelector('#aiw-dream-preset-module-list')) {
            renderAdvancedModulesList();
          }
          return advancedModulesList;
        }).catch(function(initErr) {
          advancedModulesInitPromise = null;
          console.warn('[ZhiyuPreset] init advanced modules failed:', initErr);
          if (!isStillActive()) return [];
          if (moduleListEl) {
            moduleListEl.innerHTML =
              '<div class="aiw-st-card aiw-st-pad aiw-dream-preset-center-empty" role="alert">' +
                '<span class="aiw-dream-preset-center-icon" aria-hidden="true"><i class="fa-solid fa-circle-exclamation"></i></span>' +
                '<div class="aiw-dream-preset-center-slogan">初始化提示词模块失败</div>' +
                '<div class="aiw-dream-active-preset-desc">' + esc((initErr && initErr.message) || '请稍后重试') + '</div>' +
                '<button type="button" class="aiw-st-btn-secondary" id="aiw-zhiyu-adv-modules-retry-btn">重新加载</button>' +
              '</div>';
            var retryAdvBtn = moduleListEl.querySelector('#aiw-zhiyu-adv-modules-retry-btn');
            if (retryAdvBtn) {
              retryAdvBtn.addEventListener('click', function() {
                ensureAdvancedModulesReady();
              });
            }
          }
          bridge.notifyToast(String((initErr && initErr.message) || '初始化提示词模块失败，请稍后重试'));
          return [];
        });
        return advancedModulesInitPromise;
      }

      function setActiveEditorMode(modeKey) {
        var isAdvanced = modeKey === 'advanced';
        if (typeof bridge.setInitialMode === 'function') {
          bridge.setInitialMode(isAdvanced ? 'advanced' : 'simple');
        }
        modeTabBtns.forEach(function(btn) {
          var matched = btn.getAttribute('data-preset-editor-mode') === (isAdvanced ? 'advanced' : 'simple');
          btn.classList.toggle('is-active', matched);
          btn.setAttribute('aria-selected', matched ? 'true' : 'false');
        });
        if (simplePanel) simplePanel.hidden = isAdvanced;
        if (advancedPanel) advancedPanel.hidden = !isAdvanced;
        if (isAdvanced) {
          ensureAdvancedModulesReady();
        }
      }

      function setSelectedNarrativeStyle(nextStyle) {
        selectedNarrativeStyle = nextStyle;
        styleCardBtns.forEach(function(cardBtn) {
          var matched = cardBtn.getAttribute('data-narrative-style') === nextStyle;
          cardBtn.classList.toggle('is-selected', matched);
          cardBtn.setAttribute('aria-checked', matched ? 'true' : 'false');
        });
      }

      function setSelectedStoryPacing(nextPacing) {
        selectedStoryPacing = nextPacing;
        pacingCardBtns.forEach(function(cardBtn) {
          var matched = cardBtn.getAttribute('data-story-pacing') === nextPacing;
          cardBtn.classList.toggle('is-selected', matched);
          cardBtn.setAttribute('aria-checked', matched ? 'true' : 'false');
        });
      }

      function setSelectedInteractionStyle(nextInteraction) {
        selectedInteractionStyle = nextInteraction;
        interactionCardBtns.forEach(function(cardBtn) {
          var matched = cardBtn.getAttribute('data-interaction-style') === nextInteraction;
          cardBtn.classList.toggle('is-selected', matched);
          cardBtn.setAttribute('aria-checked', matched ? 'true' : 'false');
        });
      }

      function setSelectedDetailLevel(nextLevel) {
        var num = Number(nextLevel);
        if (!Number.isFinite(num)) num = 60;
        num = Math.max(0, Math.min(100, Math.round(num)));
        selectedDetailLevel = num;
        if (detailSliderEl) {
          detailSliderEl.value = String(num);
          detailSliderEl.style.setProperty('--aiw-slider-pct', num + '%');
        }
        if (detailValueEl) {
          detailValueEl.textContent = num + '%';
        }
        if (detailDescEl) {
          detailDescEl.textContent = getDetailLevelDynamicDesc(num);
        }
      }

      modeTabBtns.forEach(function(btn) {
        btn.addEventListener('click', function() {
          var nextMode = btn.getAttribute('data-preset-editor-mode') || 'simple';
          setActiveEditorMode(nextMode);
        });
      });

      styleCardBtns.forEach(function(cardBtn) {
        cardBtn.addEventListener('click', function() {
          var nextStyle = String(cardBtn.getAttribute('data-narrative-style') || '').trim();
          if (!nextStyle) return;
          setSelectedNarrativeStyle(nextStyle);
        });
      });

      pacingCardBtns.forEach(function(cardBtn) {
        cardBtn.addEventListener('click', function() {
          var nextPacing = String(cardBtn.getAttribute('data-story-pacing') || '').trim();
          if (!nextPacing) return;
          setSelectedStoryPacing(nextPacing);
        });
      });

      interactionCardBtns.forEach(function(cardBtn) {
        cardBtn.addEventListener('click', function() {
          var nextInteraction = String(cardBtn.getAttribute('data-interaction-style') || '').trim();
          if (!nextInteraction) return;
          setSelectedInteractionStyle(nextInteraction);
        });
      });

      if (detailSliderEl) {
        var handleDetailSliderUpdate = function() {
          setSelectedDetailLevel(detailSliderEl.value);
        };
        detailSliderEl.addEventListener('input', handleDetailSliderUpdate);
        detailSliderEl.addEventListener('change', handleDetailSliderUpdate);
      }

      if (saveBtn) {
        saveBtn.addEventListener('click', async function() {
          if (isSavingSimpleSettings) return;
          if (!activePresetRecord || activePresetRecord.type === 'builtin' || activePresetRecord.isBuiltin === true || activePresetRecord.id === editorBuiltinId) {
            bridge.notifyToast('内置默认预设不支持编辑');
            return;
          }
          if (!store || typeof store.updateZhiyuPromptPresetSimpleSettings !== 'function') {
            bridge.notifyToast('本地存储模块尚未就绪，暂时无法保存设置');
            return;
          }
          isSavingSimpleSettings = true;
          saveBtn.disabled = true;
          saveBtn.textContent = '保存中…';
          try {
            var updated = await store.updateZhiyuPromptPresetSimpleSettings(activePresetRecord.id, {
              narrativeStyle: selectedNarrativeStyle,
              storyPacing: selectedStoryPacing,
              detailLevel: selectedDetailLevel,
              interactionStyle: selectedInteractionStyle
            });
            if (!isStillActive()) return;
            syncUpdatedPreset(updated);
            savedNarrativeStyle = selectedNarrativeStyle;
            savedStoryPacing = selectedStoryPacing;
            savedDetailLevel = selectedDetailLevel;
            savedInteractionStyle = selectedInteractionStyle;
            bridge.notifyToast('预设设置已保存');
          } catch (saveErr) {
            if (!isStillActive()) return;
            bridge.notifyToast(String((saveErr && saveErr.message) || '保存失败，请稍后重试'));
          } finally {
            isSavingSimpleSettings = false;
            if (isStillActive() && saveBtn) {
              saveBtn.disabled = false;
              saveBtn.textContent = '保存设置';
            }
          }
        });
      }

      if (moduleListEl) {
        moduleListEl.addEventListener('change', async function(ev) {
          var toggleInput = ev.target && ev.target.closest ? ev.target.closest('[data-preset-module-toggle]') : null;
          if (!toggleInput) return;
          var moduleId = String(toggleInput.getAttribute('data-preset-module-toggle') || '').trim();
          if (!moduleId) return;
          var nextEnabled = !!toggleInput.checked;
          var cardEl = toggleInput.closest('[data-preset-module-id]');
          if (!store || typeof store.setZhiyuPromptPresetModuleEnabled !== 'function') {
            toggleInput.checked = !nextEnabled;
            bridge.notifyToast('本地存储模块尚未就绪，暂时无法修改开关');
            return;
          }
          toggleInput.disabled = true;
          try {
            var res = await store.setZhiyuPromptPresetModuleEnabled(activePresetRecord.id, moduleId, nextEnabled);
            if (!isStillActive()) return;
            if (res) {
              if (Array.isArray(res.modules)) {
                advancedModulesList = res.modules;
                lastSavedModuleIds = res.modules.map(function(m) { return m.id; });
              }
              if (res.preset) {
                syncUpdatedPreset(res.preset);
              }
            }
            if (cardEl) {
              cardEl.classList.toggle('is-disabled', !nextEnabled);
            }
            var switchWrap = toggleInput.closest('[data-module-switch-wrap]');
            if (switchWrap) {
              switchWrap.setAttribute('title', nextEnabled ? '关闭此模块' : '启用此模块');
            }
          } catch (toggleErr) {
            if (!isStillActive()) return;
            toggleInput.checked = !nextEnabled;
            if (cardEl) {
              cardEl.classList.toggle('is-disabled', nextEnabled);
            }
            bridge.notifyToast(String((toggleErr && toggleErr.message) || '保存模块状态失败，请稍后重试'));
          } finally {
            if (isStillActive()) {
              toggleInput.disabled = false;
            }
          }
        });

        function findScrollableAncestor(el) {
          var curr = el ? el.parentElement : null;
          while (curr && curr !== document.body) {
            var st = global.getComputedStyle(curr);
            var oy = st && st.overflowY;
            if ((oy === 'auto' || oy === 'scroll') && curr.scrollHeight > curr.clientHeight + 2) {
              return curr;
            }
            curr = curr.parentElement;
          }
          return null;
        }

        function getDomModuleIds() {
          var cards = moduleListEl.querySelectorAll('[data-preset-module-id]');
          var ids = [];
          cards.forEach(function(c) {
            var id = String(c.getAttribute('data-preset-module-id') || '').trim();
            if (id) ids.push(id);
          });
          return ids;
        }

        moduleListEl.addEventListener('pointerdown', function(ev) {
          var handleEl = ev.target && ev.target.closest ? ev.target.closest('[data-preset-module-drag-handle]') : null;
          if (!handleEl) return;
          if (ev.pointerType === 'mouse' && ev.button !== 0) return;
          if (!Array.isArray(advancedModulesList) || advancedModulesList.length <= 1) return;
          var cardEl = handleEl.closest('[data-preset-module-id]');
          if (!cardEl) return;

          if (typeof activeDragCleanup === 'function') {
            activeDragCleanup(true);
          }

          ev.stopPropagation();
          if (ev.pointerType === 'mouse') {
            ev.preventDefault();
          }

          var pointerId = ev.pointerId;
          var startClientY = ev.clientY;
          var lastClientY = ev.clientY;
          var cardRect = cardEl.getBoundingClientRect();
          var pointerOffsetY = startClientY - cardRect.top;
          var cardHeight = cardRect.height;
          var initialOrderIds = getDomModuleIds();
          var scrollParent = findScrollableAncestor(moduleListEl);
          var started = false;
          var holdTimer = null;
          var autoScrollRaf = 0;

          try {
            if (typeof handleEl.setPointerCapture === 'function') {
              handleEl.setPointerCapture(pointerId);
            }
          } catch (_capErr) {}

          function updateDraggedCardPosition() {
            if (!started) return;
            var listTop = moduleListEl.getBoundingClientRect().top;
            var naturalTop = listTop + cardEl.offsetTop;
            var desiredTop = lastClientY - pointerOffsetY;
            var dy = desiredTop - naturalTop;
            cardEl.style.transform = 'translate3d(0, ' + dy + 'px, 0) scale(1.018)';

            var desiredMidY = desiredTop + cardHeight / 2;
            var cards = Array.prototype.slice.call(moduleListEl.querySelectorAll('[data-preset-module-id]'));
            var currIdx = cards.indexOf(cardEl);
            if (currIdx < 0) return;

            var swapped = false;
            if (currIdx > 0) {
              var prevCard = cards[currIdx - 1];
              var prevRect = prevCard.getBoundingClientRect();
              if (desiredMidY < prevRect.top + prevRect.height / 2) {
                var beforeTopsUp = {};
                cards.forEach(function(c) {
                  if (c !== cardEl) beforeTopsUp[c.getAttribute('data-preset-module-id')] = c.getBoundingClientRect().top;
                });
                moduleListEl.insertBefore(cardEl, prevCard);
                swapped = true;
                cards.forEach(function(c) {
                  if (c === cardEl) return;
                  var cid = c.getAttribute('data-preset-module-id');
                  var diff = (beforeTopsUp[cid] || 0) - c.getBoundingClientRect().top;
                  if (Math.abs(diff) > 0.5) {
                    c.style.transition = 'none';
                    c.style.transform = 'translate3d(0, ' + diff + 'px, 0)';
                    void c.offsetHeight;
                    c.style.transition = 'transform 0.2s cubic-bezier(0.22, 1, 0.36, 1)';
                    c.style.transform = 'translate3d(0, 0, 0)';
                  }
                });
              }
            }
            if (!swapped && currIdx < cards.length - 1) {
              var nextCard = cards[currIdx + 1];
              var nextRect = nextCard.getBoundingClientRect();
              if (desiredMidY > nextRect.top + nextRect.height / 2) {
                var beforeTopsDown = {};
                cards.forEach(function(c) {
                  if (c !== cardEl) beforeTopsDown[c.getAttribute('data-preset-module-id')] = c.getBoundingClientRect().top;
                });
                moduleListEl.insertBefore(cardEl, nextCard.nextSibling);
                swapped = true;
                cards.forEach(function(c) {
                  if (c === cardEl) return;
                  var cid = c.getAttribute('data-preset-module-id');
                  var diff = (beforeTopsDown[cid] || 0) - c.getBoundingClientRect().top;
                  if (Math.abs(diff) > 0.5) {
                    c.style.transition = 'none';
                    c.style.transform = 'translate3d(0, ' + diff + 'px, 0)';
                    void c.offsetHeight;
                    c.style.transition = 'transform 0.2s cubic-bezier(0.22, 1, 0.36, 1)';
                    c.style.transform = 'translate3d(0, 0, 0)';
                  }
                });
              }
            }

            if (swapped) {
              var updatedListTop = moduleListEl.getBoundingClientRect().top;
              var updatedNaturalTop = updatedListTop + cardEl.offsetTop;
              var nextDy = desiredTop - updatedNaturalTop;
              cardEl.style.transform = 'translate3d(0, ' + nextDy + 'px, 0) scale(1.018)';
            }
          }

          function runAutoScrollStep() {
            autoScrollRaf = 0;
            if (!started || !scrollParent) return;
            var parentRect = scrollParent.getBoundingClientRect();
            var edge = 56;
            var scrollDelta = 0;
            if (lastClientY < parentRect.top + edge) {
              scrollDelta = -Math.max(4, Math.round((parentRect.top + edge - lastClientY) * 0.22));
            } else if (lastClientY > parentRect.bottom - edge) {
              scrollDelta = Math.max(4, Math.round((lastClientY - (parentRect.bottom - edge)) * 0.22));
            }
            if (scrollDelta !== 0) {
              var prevScrollTop = scrollParent.scrollTop;
              scrollParent.scrollTop += scrollDelta;
              if (scrollParent.scrollTop !== prevScrollTop) {
                updateDraggedCardPosition();
              }
              autoScrollRaf = global.requestAnimationFrame(runAutoScrollStep);
            }
          }

          function activateDrag() {
            if (started) return;
            started = true;
            moduleListEl.classList.add('is-reordering');
            cardEl.classList.add('is-dragging');
            updateDraggedCardPosition();
          }

          holdTimer = global.setTimeout(function() {
            holdTimer = null;
            activateDrag();
          }, 110);

          function handleTouchMoveGuard(touchEv) {
            if (touchEv.cancelable) {
              touchEv.preventDefault();
            }
          }

          function handlePointerMove(moveEv) {
            if (moveEv.pointerId !== pointerId) return;
            lastClientY = moveEv.clientY;
            if (!started && Math.abs(lastClientY - startClientY) >= 4) {
              if (holdTimer) {
                global.clearTimeout(holdTimer);
                holdTimer = null;
              }
              activateDrag();
            }
            if (started) {
              if (moveEv.cancelable) {
                moveEv.preventDefault();
              }
              updateDraggedCardPosition();
              if (scrollParent && !autoScrollRaf) {
                var parentRect = scrollParent.getBoundingClientRect();
                if (lastClientY < parentRect.top + 56 || lastClientY > parentRect.bottom - 56) {
                  autoScrollRaf = global.requestAnimationFrame(runAutoScrollStep);
                }
              }
            }
          }

          function finishDrag(isCancel) {
            if (holdTimer) {
              global.clearTimeout(holdTimer);
              holdTimer = null;
            }
            if (autoScrollRaf) {
              global.cancelAnimationFrame(autoScrollRaf);
              autoScrollRaf = 0;
            }
            global.removeEventListener('pointermove', handlePointerMove);
            global.removeEventListener('pointerup', handlePointerUp);
            global.removeEventListener('pointercancel', handlePointerCancel);
            global.removeEventListener('touchmove', handleTouchMoveGuard, { passive: false });
            activeDragCleanup = null;

            try {
              if (typeof handleEl.releasePointerCapture === 'function' && handleEl.hasPointerCapture && handleEl.hasPointerCapture(pointerId)) {
                handleEl.releasePointerCapture(pointerId);
              }
            } catch (_relErr) {}

            suppressModuleCardClickUntil = Date.now() + 300;
            var wasStarted = started;
            started = false;

            var finalOrderIds = wasStarted ? getDomModuleIds() : initialOrderIds;
            moduleListEl.classList.remove('is-reordering');
            var allCards = moduleListEl.querySelectorAll('[data-preset-module-id]');
            allCards.forEach(function(c) {
              c.classList.remove('is-dragging');
              c.style.transition = '';
              c.style.transform = '';
            });

            if (isCancel) {
              if (wasStarted && isStillActive()) {
                renderAdvancedModulesList();
              }
              return;
            }

            if (wasStarted) {
              var changed = finalOrderIds.length === initialOrderIds.length && finalOrderIds.some(function(id, i) {
                return id !== initialOrderIds[i];
              });
              if (changed) {
                var nextModules = buildModulesByIdOrder(finalOrderIds, advancedModulesList);
                persistAdvancedModuleOrder(nextModules, null);
              }
            }
          }

          function handlePointerUp(upEv) {
            if (upEv.pointerId !== pointerId) return;
            finishDrag(false);
          }

          function handlePointerCancel(cancelEv) {
            if (cancelEv.pointerId !== pointerId) return;
            finishDrag(true);
          }

          activeDragCleanup = finishDrag;
          global.addEventListener('pointermove', handlePointerMove, { passive: false });
          global.addEventListener('pointerup', handlePointerUp);
          global.addEventListener('pointercancel', handlePointerCancel);
          global.addEventListener('touchmove', handleTouchMoveGuard, { passive: false });
        });

        moduleListEl.addEventListener('click', function(ev) {
          var moveBtn = ev.target && ev.target.closest ? ev.target.closest('[data-preset-module-move]') : null;
          if (moveBtn) {
            ev.stopPropagation();
            if (moveBtn.disabled) return;
            var moveDir = String(moveBtn.getAttribute('data-preset-module-move') || '').trim();
            var moveModuleId = String(moveBtn.getAttribute('data-module-id') || '').trim();
            if (!moveModuleId || (moveDir !== 'up' && moveDir !== 'down')) return;
            var currIndex = -1;
            for (var idx = 0; idx < advancedModulesList.length; idx++) {
              if (advancedModulesList[idx].id === moveModuleId) {
                currIndex = idx;
                break;
              }
            }
            if (currIndex < 0) return;
            var targetIndex = moveDir === 'up' ? currIndex - 1 : currIndex + 1;
            if (targetIndex < 0 || targetIndex >= advancedModulesList.length) return;

            var prevRects = {};
            moduleListEl.querySelectorAll('[data-preset-module-id]').forEach(function(c) {
              var cid = c.getAttribute('data-preset-module-id');
              if (cid) prevRects[cid] = c.getBoundingClientRect().top;
            });

            var nextModules = advancedModulesList.slice();
            var temp = nextModules[currIndex];
            nextModules[currIndex] = nextModules[targetIndex];
            nextModules[targetIndex] = temp;
            persistAdvancedModuleOrder(nextModules, prevRects);
            return;
          }

          if (Date.now() < suppressModuleCardClickUntil) {
            return;
          }
          if (
            ev.target &&
            ev.target.closest &&
            (
              ev.target.closest('[data-module-switch-wrap]') ||
              ev.target.closest('[data-preset-module-drag-handle]') ||
              ev.target.closest('[data-module-order-wrap]')
            )
          ) {
            return;
          }
          var cardEl = ev.target && ev.target.closest ? ev.target.closest('[data-preset-module-id]') : null;
          if (!cardEl) return;
          var moduleId = String(cardEl.getAttribute('data-preset-module-id') || '').trim();
          if (!moduleId) return;
          var targetMod = null;
          for (var mi = 0; mi < advancedModulesList.length; mi++) {
            if (advancedModulesList[mi].id === moduleId) {
              targetMod = advancedModulesList[mi];
              break;
            }
          }
          runWithDiscardConfirmIfDirty(function() {
            if (typeof bridge.openModuleDetail === 'function') {
              bridge.openModuleDetail(activePresetRecord, targetMod || { id: moduleId });
            } else if (typeof bridge.openModuleEdit === 'function') {
              bridge.openModuleEdit(activePresetRecord, targetMod || { id: moduleId });
            }
          });
        });

        moduleListEl.addEventListener('keydown', function(ev) {
          if (ev.key !== 'Enter' && ev.key !== ' ') return;
          if (
            ev.target &&
            ev.target.closest &&
            (
              ev.target.closest('[data-module-switch-wrap]') ||
              ev.target.closest('[data-preset-module-drag-handle]') ||
              ev.target.closest('[data-module-order-wrap]')
            )
          ) {
            return;
          }
          var cardEl = ev.target && ev.target.closest ? ev.target.closest('[data-preset-module-id]') : null;
          if (!cardEl) return;
          ev.preventDefault();
          cardEl.click();
        });
      }

      if (createModuleBtn) {
        createModuleBtn.addEventListener('click', function() {
          runWithDiscardConfirmIfDirty(function() {
            if (typeof bridge.openModuleCreate === 'function') {
              bridge.openModuleCreate(activePresetRecord);
            }
          });
        });
      }

      if (finalPreviewBtn) {
        finalPreviewBtn.addEventListener('click', function() {
          runWithDiscardConfirmIfDirty(function() {
            if (typeof bridge.openFinalPreview === 'function') {
              bridge.openFinalPreview(activePresetRecord);
            }
          });
        });
      }

      editorWrapEl.addEventListener('click', function(ev) {
        var helpBtn = ev.target && ev.target.closest ? ev.target.closest('[data-preset-help-key]') : null;
        if (!helpBtn) return;
        var key = String(helpBtn.getAttribute('data-preset-help-key') || '').trim();
        if (key === 'prompt-modules') {
          openPresetEditorHelpModal(bridge, PROMPT_MODULES_HELP_ITEM);
          return;
        }
        for (var gi = 0; gi < SIMPLE_MODE_GROUPS.length; gi++) {
          if (SIMPLE_MODE_GROUPS[gi].key === key) {
            openPresetEditorHelpModal(bridge, SIMPLE_MODE_GROUPS[gi]);
            break;
          }
        }
      });

      if (initialEditorMode === 'advanced') {
        ensureAdvancedModulesReady();
      }
    }

    function loadPresetForEditor() {
      if (!targetEditorId || targetEditorId === editorBuiltinId) {
        renderPresetEditorUnavailable('内置的默认知屿预设暂不支持编辑', false);
        return;
      }
      if (!store || typeof store.getZhiyuPromptPreset !== 'function') {
        renderPresetEditorUnavailable('本地存储模块尚未就绪', false);
        return;
      }
      if (editorWrapEl) {
        editorWrapEl.innerHTML =
          '<div class="aiw-st-card aiw-st-pad aiw-dream-preset-center-empty">' +
            '<div class="aiw-dream-preset-center-slogan">正在加载预设内容…</div>' +
          '</div>';
      }
      store.getZhiyuPromptPreset(targetEditorId).then(function(foundPreset) {
        if (!isStillActive()) return;
        if (!foundPreset) {
          renderPresetEditorUnavailable('未找到该自定义预设', false);
          return;
        }
        mountPresetEditorUI(foundPreset);
      }).catch(function(err) {
        console.warn('[ZhiyuPreset] load preset for editor failed:', err);
        if (!isStillActive()) return;
        renderPresetEditorUnavailable('加载预设信息失败，请重试', true);
      });
    }

    loadPresetForEditor();
  }

  // ===== 视图 B：新建提示词模块 =====
  function renderModuleCreateViewHtml(options) {
    var opts = options && typeof options === 'object' ? options : {};
    return renderSubViewShellHtml({
      title: '新建提示词模块',
      subtitle: opts.presetName || '自定义预设',
      backBtnId: 'aiw-zhiyu-preset-module-create-back',
      backLabel: '返回提示词模块',
      wrapId: 'aiw-zhiyu-preset-module-create-wrap',
      loadingText: '正在加载预设信息…',
      escapeHtml: opts.escapeHtml
    });
  }

  function mountModuleCreateView(layer, bridge) {
    if (!layer || !bridge) return;
    var esc = typeof bridge.escapeHtml === 'function' ? bridge.escapeHtml : defaultEscapeHtml;
    var store = typeof bridge.getStorage === 'function' ? bridge.getStorage() : global.AiWorkspaceStorage;
    var wrapEl = layer.querySelector('#aiw-zhiyu-preset-module-create-wrap');
    var subtitleEl = layer.querySelector('#aiw-zhiyu-preset-topbar-subtitle');
    var backBtn = layer.querySelector('#aiw-zhiyu-preset-module-create-back');
    var builtinId = (store && store.BUILTIN_ZHIYU_PROMPT_PRESET_ID) || 'builtin_default_zhiyu_preset';
    var targetPresetId = String(bridge.getPresetId ? bridge.getPresetId() : '').trim();
    var reqEpoch = typeof bridge.getEpoch === 'function' ? bridge.getEpoch() : 0;

    var formCtrl = null;

    function isStillActive() {
      if (typeof bridge.isActive === 'function' && !bridge.isActive(reqEpoch, 'zhiyu-preset-module-create')) {
        return false;
      }
      return !!layer.querySelector('#aiw-zhiyu-preset-module-create-wrap');
    }

    if (backBtn) {
      backBtn.addEventListener('click', function() {
        if (formCtrl && typeof formCtrl.isSubmitting === 'function' && formCtrl.isSubmitting()) {
          return;
        }
        if (formCtrl && typeof formCtrl.hasUnsavedChanges === 'function' && formCtrl.hasUnsavedChanges()) {
          bridge.showConfirmModal(
            '放弃未保存的修改？',
            '当前新建模块表单有未保存内容，返回后内容将不会保留。',
            '放弃并返回',
            true,
            function() {
              if (typeof bridge.setInitialMode === 'function') {
                bridge.setInitialMode('advanced');
              }
              bridge.popView();
            }
          );
          return;
        }
        if (typeof bridge.setInitialMode === 'function') {
          bridge.setInitialMode('advanced');
        }
        bridge.popView();
      });
    }

    function renderUnavailable(messageText, showRetry) {
      if (!wrapEl) return;
      formCtrl = null;
      wrapEl.innerHTML =
        '<div class="aiw-st-card aiw-st-pad aiw-dream-preset-center-empty" role="alert">' +
          '<span class="aiw-dream-preset-center-icon" aria-hidden="true"><i class="fa-solid fa-circle-exclamation"></i></span>' +
          '<div class="aiw-dream-preset-center-slogan">' + esc(messageText || '当前预设暂不支持新建模块') + '</div>' +
          (showRetry
            ? '<button type="button" class="aiw-st-btn-secondary" id="aiw-zhiyu-module-create-retry-btn">重新加载</button>'
            : '') +
        '</div>';
      if (showRetry) {
        var retryBtn = wrapEl.querySelector('#aiw-zhiyu-module-create-retry-btn');
        if (retryBtn) {
          retryBtn.addEventListener('click', function() {
            loadPresetForCreate();
          });
        }
      }
    }

    function mountCreateForm(presetRecord) {
      if (!wrapEl || !isStillActive()) return;
      if (!presetRecord || presetRecord.type === 'builtin' || presetRecord.isBuiltin === true || presetRecord.id === builtinId) {
        renderUnavailable('内置的默认知屿预设不支持新建模块', false);
        return;
      }
      var targetPreset = presetRecord;
      if (subtitleEl) {
        subtitleEl.textContent = String(targetPreset.name || '自定义预设');
      }
      formCtrl = bindPromptModuleForm(wrapEl, bridge, {
        initialName: '',
        initialDescription: '',
        initialContent: '',
        submitLabel: '创建模块',
        submittingLabel: '创建中…',
        isEditMode: false,
        onSubmit: async function(validated, ctrl) {
          if (!store || typeof store.createZhiyuPromptPresetModule !== 'function') {
            throw new Error('本地存储模块尚未就绪，暂时无法创建模块');
          }
          var createdRes = await store.createZhiyuPromptPresetModule(targetPreset.id, validated);
          if (!isStillActive()) return;
          if (ctrl) ctrl.markClean(validated.name, validated.description, validated.content);
          if (createdRes && createdRes.preset && typeof bridge.onPresetUpdated === 'function') {
            bridge.onPresetUpdated(createdRes.preset);
          }
          if (typeof bridge.setInitialMode === 'function') {
            bridge.setInitialMode('advanced');
          }
          bridge.notifyToast('提示词模块已创建');
          bridge.popView();
        }
      });
    }

    function loadPresetForCreate() {
      if (!targetPresetId || targetPresetId === builtinId) {
        renderUnavailable('内置的默认知屿预设不支持新建模块', false);
        return;
      }
      if (!store || typeof store.getZhiyuPromptPreset !== 'function') {
        renderUnavailable('本地存储模块尚未就绪', false);
        return;
      }
      if (wrapEl) {
        wrapEl.innerHTML =
          '<div class="aiw-st-card aiw-st-pad aiw-dream-preset-center-empty">' +
            '<div class="aiw-dream-preset-center-slogan">正在加载预设信息…</div>' +
          '</div>';
      }
      store.getZhiyuPromptPreset(targetPresetId).then(function(foundPreset) {
        if (!isStillActive()) return;
        if (!foundPreset) {
          renderUnavailable('未找到该自定义预设', false);
          return;
        }
        mountCreateForm(foundPreset);
      }).catch(function(err) {
        console.warn('[ZhiyuPreset] load preset for module create failed:', err);
        if (!isStillActive()) return;
        renderUnavailable('加载预设信息失败，请重试', true);
      });
    }

    loadPresetForCreate();
  }

  // ===== 视图 C：编辑提示词模块 =====
  function renderModuleEditViewHtml(options) {
    var opts = options && typeof options === 'object' ? options : {};
    return renderSubViewShellHtml({
      title: '编辑提示词模块',
      subtitle: opts.presetName || '自定义预设',
      backBtnId: 'aiw-zhiyu-preset-module-edit-back',
      backLabel: '返回模块详情',
      wrapId: 'aiw-zhiyu-preset-module-edit-wrap',
      loadingText: '正在加载模块信息…',
      escapeHtml: opts.escapeHtml
    });
  }

  function mountModuleEditView(layer, bridge) {
    if (!layer || !bridge) return;
    var esc = typeof bridge.escapeHtml === 'function' ? bridge.escapeHtml : defaultEscapeHtml;
    var store = typeof bridge.getStorage === 'function' ? bridge.getStorage() : global.AiWorkspaceStorage;
    var wrapEl = layer.querySelector('#aiw-zhiyu-preset-module-edit-wrap');
    var subtitleEl = layer.querySelector('#aiw-zhiyu-preset-topbar-subtitle');
    var backBtn = layer.querySelector('#aiw-zhiyu-preset-module-edit-back');
    var builtinId = (store && store.BUILTIN_ZHIYU_PROMPT_PRESET_ID) || 'builtin_default_zhiyu_preset';
    var targetPresetId = String(bridge.getPresetId ? bridge.getPresetId() : '').trim();
    var targetModuleId = String(bridge.getModuleId ? bridge.getModuleId() : '').trim();
    var reqEpoch = typeof bridge.getEpoch === 'function' ? bridge.getEpoch() : 0;

    var formCtrl = null;

    function isStillActive() {
      if (typeof bridge.isActive === 'function' && !bridge.isActive(reqEpoch, 'zhiyu-preset-module-edit')) {
        return false;
      }
      return !!layer.querySelector('#aiw-zhiyu-preset-module-edit-wrap');
    }

    if (backBtn) {
      backBtn.addEventListener('click', function() {
        if (formCtrl && typeof formCtrl.isSubmitting === 'function' && formCtrl.isSubmitting()) {
          return;
        }
        if (formCtrl && typeof formCtrl.hasUnsavedChanges === 'function' && formCtrl.hasUnsavedChanges()) {
          bridge.showConfirmModal(
            '放弃未保存的修改？',
            '当前模块编辑表单有未保存更改，返回后这些更改将不会保留。',
            '放弃并返回',
            true,
            function() {
              if (typeof bridge.setInitialMode === 'function') {
                bridge.setInitialMode('advanced');
              }
              bridge.popView();
            }
          );
          return;
        }
        if (typeof bridge.setInitialMode === 'function') {
          bridge.setInitialMode('advanced');
        }
        bridge.popView();
      });
    }

    function renderUnavailable(messageText, showRetry) {
      if (!wrapEl) return;
      formCtrl = null;
      wrapEl.innerHTML =
        '<div class="aiw-st-card aiw-st-pad aiw-dream-preset-center-empty" role="alert">' +
          '<span class="aiw-dream-preset-center-icon" aria-hidden="true"><i class="fa-solid fa-circle-exclamation"></i></span>' +
          '<div class="aiw-dream-preset-center-slogan">' + esc(messageText || '该提示词模块暂不支持编辑') + '</div>' +
          (showRetry
            ? '<button type="button" class="aiw-st-btn-secondary" id="aiw-zhiyu-module-edit-retry-btn">重新加载</button>'
            : '') +
        '</div>';
      if (showRetry) {
        var retryBtn = wrapEl.querySelector('#aiw-zhiyu-module-edit-retry-btn');
        if (retryBtn) {
          retryBtn.addEventListener('click', function() {
            loadPresetForEdit();
          });
        }
      }
    }

    function mountEditForm(presetRecord, modRecord) {
      if (!wrapEl || !isStillActive()) return;
      if (!presetRecord || presetRecord.type === 'builtin' || presetRecord.isBuiltin === true || presetRecord.id === builtinId) {
        renderUnavailable('内置的默认知屿预设不支持编辑', false);
        return;
      }
      if (!modRecord || !modRecord.id) {
        renderUnavailable('未找到对应的提示词模块', false);
        return;
      }
      var targetPreset = presetRecord;
      var targetMod = modRecord;
      if (subtitleEl) {
        subtitleEl.textContent = String(targetPreset.name || '自定义预设');
      }
      formCtrl = bindPromptModuleForm(wrapEl, bridge, {
        initialName: targetMod.name || '',
        initialDescription: targetMod.description || '',
        initialContent: typeof targetMod.content === 'string' ? targetMod.content : '',
        submitLabel: '保存修改',
        submittingLabel: '保存中…',
        isEditMode: true,
        onSubmit: async function(validated, ctrl) {
          if (!store || typeof store.updateZhiyuPromptPresetModule !== 'function') {
            throw new Error('本地存储模块尚未就绪，暂时无法保存修改');
          }
          var updatedRes = await store.updateZhiyuPromptPresetModule(targetPreset.id, targetMod.id, validated);
          if (!isStillActive()) return;
          if (ctrl) ctrl.markClean(validated.name, validated.description, validated.content);
          if (updatedRes && updatedRes.preset && typeof bridge.onPresetUpdated === 'function') {
            bridge.onPresetUpdated(updatedRes.preset);
          }
          if (typeof bridge.setInitialMode === 'function') {
            bridge.setInitialMode('advanced');
          }
          bridge.notifyToast('提示词模块已更新');
          bridge.popView();
        }
      });
    }

    function loadPresetForEdit() {
      if (!targetPresetId || targetPresetId === builtinId) {
        renderUnavailable('内置的默认知屿预设不支持编辑', false);
        return;
      }
      if (!targetModuleId) {
        renderUnavailable('未找到对应的提示词模块', false);
        return;
      }
      if (!store || typeof store.getZhiyuPromptPreset !== 'function') {
        renderUnavailable('本地存储模块尚未就绪', false);
        return;
      }
      if (wrapEl) {
        wrapEl.innerHTML =
          '<div class="aiw-st-card aiw-st-pad aiw-dream-preset-center-empty">' +
            '<div class="aiw-dream-preset-center-slogan">正在加载模块信息…</div>' +
          '</div>';
      }
      store.getZhiyuPromptPreset(targetPresetId).then(function(foundPreset) {
        if (!isStillActive()) return;
        if (!foundPreset) {
          renderUnavailable('未找到该自定义预设', false);
          return;
        }
        var mods = typeof store.getZhiyuPromptPresetModules === 'function'
          ? store.getZhiyuPromptPresetModules(foundPreset)
          : [];
        var matched = null;
        for (var i = 0; i < mods.length; i++) {
          if (mods[i].id === targetModuleId) {
            matched = mods[i];
            break;
          }
        }
        mountEditForm(foundPreset, matched);
      }).catch(function(err) {
        console.warn('[ZhiyuPreset] load preset for module edit failed:', err);
        if (!isStillActive()) return;
        renderUnavailable('加载模块信息失败，请重试', true);
      });
    }

    loadPresetForEdit();
  }

  // ===== 阶段 3 移植：织梦变量工具栏、注入位置与规则优先级配置及帮助弹窗 =====
  var ZHIYU_PROMPT_VARIABLES = [
    {
      token: '{{char}}',
      label: '当前角色名称',
      desc: '引用当前织梦剧场中的角色名称。',
      example: '请保持 {{char}} 的性格与行为逻辑一致。'
    },
    {
      token: '{{user}}',
      label: '用户角色名称',
      desc: '引用当前剧场中用户扮演的角色名称。',
      example: '不要替 {{user}} 决定关键行动或心理活动。'
    },
    {
      token: '{{story}}',
      label: '当前故事名称',
      desc: '引用当前织梦剧场的故事标题。',
      example: '请根据《{{story}}》的故事背景自然推进剧情。'
    }
  ];

  var ENTRY_INJECTION_OPTIONS = [
    {
      value: 'preset',
      emoji: '🌷',
      label: '预设规则区域（默认推荐）',
      shortLabel: '预设规则区域',
      desc: '将该提示词作为相对稳定的创作规则，适用于整个故事。',
      suitable: '适合：核心叙事规则、角色行为约束、文风要求。'
    },
    {
      value: 'after_story',
      emoji: '📖',
      label: '故事设定之后',
      shortLabel: '故事设定之后',
      desc: '将该提示词放在当前故事背景与人物设定之后，帮助 AI 结合故事理解规则。',
      suitable: '适合：世界观补充、人物关系、特定剧情要求。'
    },
    {
      value: 'after_recent',
      emoji: '✨',
      label: '最近剧情之后',
      shortLabel: '最近剧情之后',
      desc: '将该提示词放在近期剧情内容之后，用于补充当前阶段需要关注的创作要求。',
      suitable: '适合：近期剧情提醒、场景描写要求、阶段性叙事规则。'
    }
  ];

  var ENTRY_PRIORITY_OPTIONS = [
    {
      value: 'normal',
      emoji: '🍃',
      label: '普通（默认）',
      shortLabel: '普通',
      desc: '适用于一般文风、描写和表达偏好。'
    },
    {
      value: 'high',
      emoji: '🌷',
      label: '重要',
      shortLabel: '重要',
      desc: '适用于角色性格、人物关系、剧情连续性等重要规则。'
    },
    {
      value: 'critical',
      emoji: '✨',
      label: '核心',
      shortLabel: '核心',
      desc: '适用于用户特别希望保留的创作原则。'
    }
  ];

  function resolveEntryInjectionPosition(store, entryRecord) {
    if (store && typeof store.getZhiyuPromptEntryInjectionPosition === 'function') {
      return store.getZhiyuPromptEntryInjectionPosition(entryRecord);
    }
    var raw = entryRecord && entryRecord.injectionPosition ? String(entryRecord.injectionPosition).trim() : '';
    for (var i = 0; i < ENTRY_INJECTION_OPTIONS.length; i++) {
      if (ENTRY_INJECTION_OPTIONS[i].value === raw) return raw;
    }
    return 'preset';
  }

  function getEntryInjectionOption(posValue) {
    var val = String(posValue || '').trim();
    for (var i = 0; i < ENTRY_INJECTION_OPTIONS.length; i++) {
      if (ENTRY_INJECTION_OPTIONS[i].value === val) {
        return ENTRY_INJECTION_OPTIONS[i];
      }
    }
    return ENTRY_INJECTION_OPTIONS[0];
  }

  function resolveEntryPriority(store, entryRecord) {
    if (store && typeof store.getZhiyuPromptEntryPriority === 'function') {
      return store.getZhiyuPromptEntryPriority(entryRecord);
    }
    var raw = entryRecord && entryRecord.priority ? String(entryRecord.priority).trim() : '';
    for (var i = 0; i < ENTRY_PRIORITY_OPTIONS.length; i++) {
      if (ENTRY_PRIORITY_OPTIONS[i].value === raw) return raw;
    }
    return 'normal';
  }

  function getEntryPriorityOption(priorityValue) {
    var val = String(priorityValue || '').trim();
    for (var i = 0; i < ENTRY_PRIORITY_OPTIONS.length; i++) {
      if (ENTRY_PRIORITY_OPTIONS[i].value === val) {
        return ENTRY_PRIORITY_OPTIONS[i];
      }
    }
    return ENTRY_PRIORITY_OPTIONS[0];
  }

  function resolveEntryEnabled(store, entryRecord) {
    if (store && typeof store.isZhiyuPromptEntryEnabled === 'function') {
      return store.isZhiyuPromptEntryEnabled(entryRecord);
    }
    if (!entryRecord || typeof entryRecord !== 'object') return true;
    return entryRecord.enabled !== false;
  }

  function resolveModuleEntries(store, modRecord) {
    if (!modRecord || typeof modRecord !== 'object') return [];
    if (store && typeof store.getZhiyuPromptModuleEntries === 'function') {
      return store.getZhiyuPromptModuleEntries(modRecord);
    }
    if (Array.isArray(modRecord.entries)) {
      return modRecord.entries.slice();
    }
    var legacyContent = typeof modRecord.content === 'string' ? modRecord.content : '';
    if (legacyContent.trim()) {
      return [{
        id: 'zhiyu_entry_legacy_' + String(modRecord.id || 'mod'),
        title: '原有提示词',
        content: legacyContent,
        enabled: true,
        injectionPosition: resolveEntryInjectionPosition(store, modRecord),
        priority: resolveEntryPriority(store, modRecord),
        createdAt: Number(modRecord.createdAt) || Date.now(),
        updatedAt: Number(modRecord.updatedAt) || Date.now()
      }];
    }
    return [];
  }

  function formatEntrySummary(contentText) {
    var singleLine = String(contentText == null ? '' : contentText)
      .replace(/\r?\n+/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
    if (!singleLine) return '暂无提示词内容';
    return singleLine.length > 72 ? (singleLine.slice(0, 72) + '…') : singleLine;
  }

  function openVariablesHelpModal(bridge) {
    var esc = bridge && typeof bridge.escapeHtml === 'function' ? bridge.escapeHtml : defaultEscapeHtml;
    var listHtml = ZHIYU_PROMPT_VARIABLES.map(function(item) {
      return (
        '<div class="aiw-dream-preset-help-example-item aiw-dream-var-help-item">' +
          '<div class="aiw-dream-var-help-item-head">' +
            '<code class="aiw-dream-var-token-badge">' + esc(item.token) + '</code>' +
            '<span class="aiw-dream-preset-help-example-tag">' + esc(item.label) + '</span>' +
          '</div>' +
          '<p class="aiw-dream-preset-help-text">' + esc(item.desc) + '</p>' +
          '<p class="aiw-dream-var-help-example">示例：「' + esc(item.example) + '」</p>' +
        '</div>'
      );
    }).join('');
    var helpBodyHtml =
      '<div class="aiw-dream-preset-help-body">' +
        '<div class="aiw-dream-preset-help-block">' +
          '<div class="aiw-dream-preset-help-label">简单解释</div>' +
          '<p class="aiw-dream-preset-help-text">变量是一种可以在提示词中使用的动态占位符。后续在织梦剧场应用预设时，它们会对应当前故事中的角色名称、用户角色名称或故事标题，让你编写一次规则即可自然适配不同剧场。</p>' +
        '</div>' +
        '<div class="aiw-dream-preset-help-block">' +
          '<div class="aiw-dream-preset-help-label">内置织梦变量</div>' +
          '<div class="aiw-dream-preset-help-examples">' + listHtml + '</div>' +
        '</div>' +
        '<div class="aiw-dream-preset-help-block">' +
          '<div class="aiw-dream-preset-help-label">使用提示</div>' +
          '<p class="aiw-dream-preset-help-text">插入变量只会把占位符写入当前编辑框的光标位置，不会自动保存。完成编辑后请记得点击底部的保存按钮。</p>' +
        '</div>' +
      '</div>';
    var helpFooterHtml =
      '<button type="button" class="aiw-st-btn-primary aiw-st-btn-sm aiw-dream-preset-help-close-btn" id="aiw-dream-var-help-close">关闭</button>';
    var modal = bridge.showCustomModal('什么是织梦变量？', helpBodyHtml, helpFooterHtml);
    if (!modal) return;
    var closeBtn = modal.querySelector('#aiw-dream-var-help-close');
    if (closeBtn) {
      closeBtn.addEventListener('click', function() {
        bridge.closeModalOverlay();
      });
    }
  }

  function insertVariableAtCursor(bridge, textareaEl, token, savedSelection, maxLength) {
    if (!textareaEl || !token) return { inserted: false };
    var rawVal = String(textareaEl.value || '');
    var limit = typeof maxLength === 'number' && maxLength > 0 ? maxLength : 10000;
    var start = rawVal.length;
    var end = rawVal.length;
    if (
      savedSelection &&
      typeof savedSelection.start === 'number' &&
      typeof savedSelection.end === 'number' &&
      isFinite(savedSelection.start) &&
      isFinite(savedSelection.end)
    ) {
      start = Math.max(0, Math.min(rawVal.length, savedSelection.start));
      end = Math.max(start, Math.min(rawVal.length, savedSelection.end));
    } else if (
      typeof document !== 'undefined' &&
      document.activeElement === textareaEl &&
      typeof textareaEl.selectionStart === 'number' &&
      typeof textareaEl.selectionEnd === 'number' &&
      isFinite(textareaEl.selectionStart) &&
      isFinite(textareaEl.selectionEnd)
    ) {
      start = Math.max(0, Math.min(rawVal.length, textareaEl.selectionStart));
      end = Math.max(start, Math.min(rawVal.length, textareaEl.selectionEnd));
    }
    var nextVal = rawVal.slice(0, start) + token + rawVal.slice(end);
    if (nextVal.length > limit) {
      if (bridge && typeof bridge.notifyToast === 'function') {
        bridge.notifyToast('提示词内容已接近字数上限，无法继续插入变量');
      }
      return { inserted: false, reason: 'max_length' };
    }
    textareaEl.value = nextVal;
    var newCaret = start + token.length;
    try {
      if (typeof textareaEl.focus === 'function') textareaEl.focus();
      if (typeof textareaEl.setSelectionRange === 'function') {
        textareaEl.setSelectionRange(newCaret, newCaret);
      }
    } catch (_focusErr) {}
    try {
      if (typeof Event === 'function') {
        textareaEl.dispatchEvent(new Event('input', { bubbles: true }));
      } else {
        textareaEl.dispatchEvent({ type: 'input', bubbles: true });
      }
    } catch (_evErr) {}
    return { inserted: true, value: nextVal, caret: newCaret };
  }

  function bindVariableToolbar(bridge, textareaEl, insertBtnEl, helpBtnEl) {
    if (!textareaEl) return;
    var esc = bridge && typeof bridge.escapeHtml === 'function' ? bridge.escapeHtml : defaultEscapeHtml;
    var lastSelection = null;

    function captureSelection(onlyWhenFocused) {
      if (onlyWhenFocused && typeof document !== 'undefined' && document.activeElement !== textareaEl) return;
      try {
        if (
          typeof textareaEl.selectionStart === 'number' &&
          typeof textareaEl.selectionEnd === 'number' &&
          isFinite(textareaEl.selectionStart) &&
          isFinite(textareaEl.selectionEnd)
        ) {
          lastSelection = {
            start: textareaEl.selectionStart,
            end: textareaEl.selectionEnd
          };
        }
      } catch (_selErr) {}
    }

    ['keyup', 'mouseup', 'select', 'input', 'click', 'blur'].forEach(function(evtName) {
      textareaEl.addEventListener(evtName, function() {
        captureSelection(false);
      });
    });

    if (insertBtnEl) {
      ['pointerdown', 'mousedown'].forEach(function(evtName) {
        insertBtnEl.addEventListener(evtName, function() {
          captureSelection(true);
        });
      });

      insertBtnEl.addEventListener('click', function() {
        captureSelection(true);
        var snapshot = lastSelection
          ? { start: lastSelection.start, end: lastSelection.end }
          : null;
        var cardsHtml = ZHIYU_PROMPT_VARIABLES.map(function(item) {
          return (
            '<div class="aiw-dream-var-picker-card">' +
              '<div class="aiw-dream-var-picker-top">' +
                '<div class="aiw-dream-var-picker-title-wrap">' +
                  '<code class="aiw-dream-var-token-badge">' + esc(item.token) + '</code>' +
                  '<span class="aiw-dream-var-name">' + esc(item.label) + '</span>' +
                '</div>' +
                '<button type="button" class="aiw-dream-var-pick-btn" data-dream-var-token="' + esc(item.token) + '">插入</button>' +
              '</div>' +
              '<p class="aiw-dream-var-desc">' + esc(item.desc) + '</p>' +
              '<p class="aiw-dream-var-example">示例：「' + esc(item.example) + '」</p>' +
            '</div>'
          );
        }).join('');
        var pickerBodyHtml =
          '<div class="aiw-dream-var-picker-body">' +
            '<p class="aiw-dream-var-picker-hint">选择要插入的织梦变量，将自动写入当前光标位置。</p>' +
            '<div class="aiw-dream-var-picker-list">' + cardsHtml + '</div>' +
          '</div>';
        var pickerFooterHtml =
          '<button type="button" class="aiw-st-btn aiw-st-btn-sm" id="aiw-dream-var-picker-cancel">取消</button>';
        var modal = bridge.showCustomModal('插入织梦变量', pickerBodyHtml, pickerFooterHtml);
        if (!modal) return;
        var cancelBtn = modal.querySelector('#aiw-dream-var-picker-cancel');
        if (cancelBtn) {
          cancelBtn.addEventListener('click', function() {
            bridge.closeModalOverlay();
            try {
              if (typeof textareaEl.focus === 'function') textareaEl.focus();
              if (snapshot && typeof textareaEl.setSelectionRange === 'function') {
                var len = String(textareaEl.value || '').length;
                var s = Math.max(0, Math.min(len, snapshot.start));
                var e = Math.max(s, Math.min(len, snapshot.end));
                textareaEl.setSelectionRange(s, e);
              }
            } catch (_restoreErr) {}
          });
        }
        var pickBtns = modal.querySelectorAll('[data-dream-var-token]');
        pickBtns.forEach(function(btn) {
          btn.addEventListener('click', function() {
            var token = String(btn.getAttribute('data-dream-var-token') || '');
            if (!token) return;
            bridge.closeModalOverlay();
            var res = insertVariableAtCursor(bridge, textareaEl, token, snapshot, 10000);
            if (res && res.inserted) {
              lastSelection = { start: res.caret, end: res.caret };
            }
          });
        });
      });
    }

    if (helpBtnEl) {
      helpBtnEl.addEventListener('click', function() {
        openVariablesHelpModal(bridge);
      });
    }
  }

  function openEntryInjectionHelpModal(bridge) {
    var helpBodyHtml =
      '<div class="aiw-dream-preset-help-body">' +
        '<div class="aiw-dream-preset-help-block">' +
          '<div class="aiw-dream-preset-help-label">简单解释</div>' +
          '<p class="aiw-dream-preset-help-text">注入位置决定当前提示词条目在 AI 接收的故事上下文中被安排在哪个区域。不同位置适合不同类型的创作规则。</p>' +
        '</div>' +
        '<div class="aiw-dream-preset-help-block">' +
          '<div class="aiw-dream-preset-help-label">使用示例</div>' +
          '<div class="aiw-dream-preset-help-example-list">' +
            '<div class="aiw-dream-preset-help-example-item">' +
              '<div class="aiw-dream-preset-help-example-tag">长期稳定规则：</div>' +
              '<p class="aiw-dream-preset-help-text">假设条目内容是：「角色应保持稳定的性格，不要突然改变行为逻辑。」推荐选择「预设规则区域」，因为这是一条需要长期遵循的规则。</p>' +
            '</div>' +
            '<div class="aiw-dream-preset-help-example-item">' +
              '<div class="aiw-dream-preset-help-example-tag">当前阶段要求：</div>' +
              '<p class="aiw-dream-preset-help-text">如果条目内容是：「当前场景注重雨夜氛围和人物之间的情绪变化。」可以选择「最近剧情之后」，因为这条规则主要针对当前剧情。</p>' +
            '</div>' +
          '</div>' +
        '</div>' +
        '<div class="aiw-dream-preset-help-block">' +
          '<div class="aiw-dream-preset-help-label">推荐建议</div>' +
          '<p class="aiw-dream-preset-help-text">如果不确定应该选择哪里，保持默认的『预设规则区域』即可。</p>' +
        '</div>' +
        '<div class="aiw-dream-preset-help-block">' +
          '<div class="aiw-dream-preset-help-label">作用范围与特别提醒</div>' +
          '<p class="aiw-dream-preset-help-text">注入位置与规则优先级只作用于当前提示词条目，不影响同类别下的其他条目。</p>' +
          '<p class="aiw-dream-preset-help-text" style="margin-top:6px;">注入位置不代表规则的权限等级，也不保证某个位置一定更有效。实际效果还受到模型、上下文长度和其他规则影响。</p>' +
        '</div>' +
      '</div>';
    var helpFooterHtml =
      '<button type="button" class="aiw-st-btn-primary aiw-st-btn-sm aiw-dream-preset-help-close-btn" id="aiw-dream-preset-help-close">关闭</button>';
    var modal = bridge.showCustomModal('什么是注入位置？', helpBodyHtml, helpFooterHtml);
    if (!modal) return;
    var closeBtn = modal.querySelector('#aiw-dream-preset-help-close');
    if (closeBtn) {
      closeBtn.addEventListener('click', function() {
        bridge.closeModalOverlay();
      });
    }
  }

  function openEntryPriorityHelpModal(bridge) {
    var helpBodyHtml =
      '<div class="aiw-dream-preset-help-body">' +
        '<div class="aiw-dream-preset-help-block">' +
          '<div class="aiw-dream-preset-help-label">简单解释</div>' +
          '<p class="aiw-dream-preset-help-text">规则优先级用于标记不同提示词条目的重要程度，方便以后检查和处理创作规则之间的冲突。</p>' +
        '</div>' +
        '<div class="aiw-dream-preset-help-block">' +
          '<div class="aiw-dream-preset-help-label">使用示例</div>' +
          '<div class="aiw-dream-preset-help-example-list">' +
            '<div class="aiw-dream-preset-help-example-item">' +
              '<div class="aiw-dream-preset-help-example-tag">条目 A（优先级：普通）：</div>' +
              '<p class="aiw-dream-preset-help-text">「故事语言尽量轻松幽默。」</p>' +
            '</div>' +
            '<div class="aiw-dream-preset-help-example-item">' +
              '<div class="aiw-dream-preset-help-example-tag">条目 B（优先级：核心）：</div>' +
              '<p class="aiw-dream-preset-help-text">「角色必须保持既定性格，不应突然改变行为逻辑。」</p>' +
            '</div>' +
            '<p class="aiw-dream-preset-help-text">当两条规则的要求发生冲突时，后续的规则检查功能可以优先提示保留条目 B 的要求。</p>' +
          '</div>' +
        '</div>' +
        '<div class="aiw-dream-preset-help-block">' +
          '<div class="aiw-dream-preset-help-label">推荐建议</div>' +
          '<p class="aiw-dream-preset-help-text">普通文风要求选择『普通』，重要人物规则选择『重要』。只有特别关键的创作原则才建议选择『核心』。</p>' +
        '</div>' +
        '<div class="aiw-dream-preset-help-block">' +
          '<div class="aiw-dream-preset-help-label">作用范围与特别提醒</div>' +
          '<p class="aiw-dream-preset-help-text">注入位置与规则优先级只作用于当前提示词条目，不影响同类别下的其他条目。</p>' +
          '<p class="aiw-dream-preset-help-text" style="margin-top:6px;">优先级仅作为后续规则冲突检查的参考，不会自动提高 AI 对某条规则的服从程度，也不能覆盖平台固定规则。</p>' +
        '</div>' +
      '</div>';
    var helpFooterHtml =
      '<button type="button" class="aiw-st-btn-primary aiw-st-btn-sm aiw-dream-preset-help-close-btn" id="aiw-dream-preset-help-close">关闭</button>';
    var modal = bridge.showCustomModal('什么是规则优先级？', helpBodyHtml, helpFooterHtml);
    if (!modal) return;
    var closeBtn = modal.querySelector('#aiw-dream-preset-help-close');
    if (closeBtn) {
      closeBtn.addEventListener('click', function() {
        bridge.closeModalOverlay();
      });
    }
  }

  function openModuleEntriesHelpModal(bridge) {
    var helpBodyHtml =
      '<div class="aiw-dream-preset-help-body">' +
        '<div class="aiw-dream-preset-help-block">' +
          '<div class="aiw-dream-preset-help-label">说明</div>' +
          '<p class="aiw-dream-preset-help-text">一个模块可以包含多条独立的提示词。建议将不同的创作要求拆分为不同条目，方便后续管理。</p>' +
        '</div>' +
        '<div class="aiw-dream-preset-help-block">' +
          '<div class="aiw-dream-preset-help-label">示例</div>' +
          '<p class="aiw-dream-preset-help-text aiw-dream-preset-help-example-intro">角色行为约束模块下，可以分别建立：</p>' +
          '<ul class="aiw-dream-preset-help-order-list">' +
            '<li>角色性格一致性</li>' +
            '<li>人物关系发展</li>' +
            '<li>用户自主权</li>' +
          '</ul>' +
        '</div>' +
        '<div class="aiw-dream-preset-help-block">' +
          '<div class="aiw-dream-preset-help-label">推荐</div>' +
          '<p class="aiw-dream-preset-help-text">一条提示词集中描述一个相对完整的创作要求。</p>' +
        '</div>' +
        '<div class="aiw-dream-preset-help-block aiw-dream-preset-help-divider">' +
          '<div class="aiw-dream-preset-help-label">如何使用独立开关？</div>' +
          '<p class="aiw-dream-preset-help-text">你可以单独关闭某条提示词，而不影响同类别下的其他规则。</p>' +
          '<div class="aiw-dream-preset-help-example-item" style="margin-top:8px;">' +
            '<div class="aiw-dream-preset-help-example-tag">示例</div>' +
            '<p class="aiw-dream-preset-help-text">在角色行为约束中，可以暂时关闭『情感表达限制』，同时保留『角色性格一致性』。</p>' +
          '</div>' +
          '<p class="aiw-dream-preset-help-text" style="margin-top:8px;">提醒：关闭条目不会删除内容。只有所属模块和当前条目同时开启时，该条目才会被纳入后续提示词组装。</p>' +
        '</div>' +
        '<div class="aiw-dream-preset-help-block aiw-dream-preset-help-divider">' +
          '<div class="aiw-dream-preset-help-label">如何调整提示词顺序？</div>' +
          '<p class="aiw-dream-preset-help-text">你可以自由调整同一模块下的提示词排列顺序，方便组织创作规则。</p>' +
          '<div class="aiw-dream-preset-help-example-item" style="margin-top:8px;">' +
            '<div class="aiw-dream-preset-help-example-tag">示例</div>' +
            '<p class="aiw-dream-preset-help-text aiw-dream-preset-help-example-intro">角色行为约束：</p>' +
            '<ol class="aiw-dream-preset-help-order-list">' +
              '<li>角色性格一致性</li>' +
              '<li>人物关系发展</li>' +
              '<li>用户自主权</li>' +
            '</ol>' +
          '</div>' +
          '<p class="aiw-dream-preset-help-text" style="margin-top:8px;">提醒：条目顺序只决定同一注入区域内的排列次序。不同注入位置的条目，后续会按照各自的注入区域组装。</p>' +
        '</div>' +
        '<div class="aiw-dream-preset-help-block aiw-dream-preset-help-divider">' +
          '<div class="aiw-dream-preset-help-label">关于删除条目</div>' +
          '<p class="aiw-dream-preset-help-text">删除会移除当前提示词条目。如果只是暂时不想使用，建议关闭条目开关，而不是删除。</p>' +
        '</div>' +
      '</div>';
    var helpFooterHtml =
      '<button type="button" class="aiw-st-btn-primary aiw-st-btn-sm aiw-dream-preset-help-close-btn" id="aiw-dream-preset-help-close">关闭</button>';
    var modal = bridge.showCustomModal('什么是提示词条目？', helpBodyHtml, helpFooterHtml);
    if (!modal) return;
    var closeBtn = modal.querySelector('#aiw-dream-preset-help-close');
    if (closeBtn) {
      closeBtn.addEventListener('click', function() {
        bridge.closeModalOverlay();
      });
    }
  }

  function openEntryDuplicateHelpModal(bridge) {
    var helpBodyHtml =
      '<div class="aiw-dream-preset-help-body">' +
        '<div class="aiw-dream-preset-help-block">' +
          '<div class="aiw-dream-preset-help-label">说明</div>' +
          '<p class="aiw-dream-preset-help-text">复制可以快速创建一条与当前提示词相同的规则，方便在原有内容基础上进行修改。</p>' +
        '</div>' +
        '<div class="aiw-dream-preset-help-block">' +
          '<div class="aiw-dream-preset-help-label">示例</div>' +
          '<p class="aiw-dream-preset-help-text">复制『角色性格一致性』后，可以将副本修改为另一种人物行为规则，而不影响原条目。</p>' +
        '</div>' +
        '<div class="aiw-dream-preset-help-block">' +
          '<div class="aiw-dream-preset-help-label">提醒</div>' +
          '<p class="aiw-dream-preset-help-text">复制后的条目完全独立。修改副本不会改变原条目。</p>' +
        '</div>' +
      '</div>';
    var helpFooterHtml =
      '<button type="button" class="aiw-st-btn-primary aiw-st-btn-sm aiw-dream-preset-help-close-btn" id="aiw-dream-preset-help-close">关闭</button>';
    var modal = bridge.showCustomModal('什么是复制条目？', helpBodyHtml, helpFooterHtml);
    if (!modal) return;
    var closeBtn = modal.querySelector('#aiw-dream-preset-help-close');
    if (closeBtn) {
      closeBtn.addEventListener('click', function() {
        bridge.closeModalOverlay();
      });
    }
  }

  function loadMigratedZhiyuPreset(store, presetId, builtinId) {
    if (!store || typeof store.getZhiyuPromptPreset !== 'function') {
      return Promise.reject(new Error('本地存储模块尚未就绪'));
    }
    if (typeof store.migrateZhiyuPromptPresetModuleEntries === 'function' && presetId !== builtinId) {
      return store.migrateZhiyuPromptPresetModuleEntries(presetId).then(function(migRes) {
        if (migRes && migRes.preset) return migRes.preset;
        return store.getZhiyuPromptPreset(presetId);
      }).catch(function() {
        return store.getZhiyuPromptPreset(presetId);
      });
    }
    return store.getZhiyuPromptPreset(presetId);
  }

  function findModuleInPreset(store, presetRecord, moduleId) {
    if (!presetRecord || !moduleId) return null;
    var mods = (store && typeof store.getZhiyuPromptPresetModules === 'function')
      ? store.getZhiyuPromptPresetModules(presetRecord)
      : [];
    for (var i = 0; i < mods.length; i++) {
      if (mods[i] && mods[i].id === moduleId) {
        return mods[i];
      }
    }
    return null;
  }

  function findEntryInModule(store, modRecord, entryId) {
    if (!modRecord || !entryId) return null;
    var entries = resolveModuleEntries(store, modRecord);
    for (var i = 0; i < entries.length; i++) {
      if (entries[i] && entries[i].id === entryId) {
        return entries[i];
      }
    }
    return null;
  }

  // ===== 视图 D：模块详情（zhiyu-preset-module-detail） =====
  function renderModuleDetailViewHtml(options) {
    var opts = options && typeof options === 'object' ? options : {};
    return renderSubViewShellHtml({
      title: '模块详情',
      subtitle: opts.presetName || '自定义预设',
      backBtnId: 'aiw-zhiyu-preset-module-detail-back',
      backLabel: '返回提示词模块',
      wrapId: 'aiw-zhiyu-preset-module-detail-wrap',
      loadingText: '正在加载模块详情…',
      escapeHtml: opts.escapeHtml
    });
  }

  function mountModuleDetailView(layer, bridge) {
    if (!layer || !bridge) return;
    var esc = typeof bridge.escapeHtml === 'function' ? bridge.escapeHtml : defaultEscapeHtml;
    var store = typeof bridge.getStorage === 'function' ? bridge.getStorage() : global.AiWorkspaceStorage;
    var modDetailWrapEl = layer.querySelector('#aiw-zhiyu-preset-module-detail-wrap');
    var modDetailSubtitleEl = layer.querySelector('#aiw-zhiyu-preset-topbar-subtitle');
    var backBtn = layer.querySelector('#aiw-zhiyu-preset-module-detail-back');
    var builtinId = (store && store.BUILTIN_ZHIYU_PROMPT_PRESET_ID) || 'builtin_default_zhiyu_preset';
    var targetModPresetId = String(bridge.getPresetId ? bridge.getPresetId() : '').trim();
    var targetModuleId = String(bridge.getModuleId ? bridge.getModuleId() : '').trim();
    var reqEpoch = typeof bridge.getEpoch === 'function' ? bridge.getEpoch() : 0;

    var currentDetailModPreset = null;
    var currentDetailModule = null;
    var highlightEntryId = typeof bridge.consumeHighlightEntryId === 'function'
      ? String(bridge.consumeHighlightEntryId() || '').trim()
      : '';
    var pendingUndoPayload = typeof bridge.consumeDeletedUndoPayload === 'function'
      ? bridge.consumeDeletedUndoPayload()
      : null;
    var currentEntriesList = [];
    var lastSavedEntryIds = [];
    var entryReorderSaveChain = Promise.resolve();
    var entryReorderSeq = 0;
    var suppressEntryCardClickUntil = 0;
    var activeEntryDragCleanup = null;
    var entryToggleBusyMap = {};
    var highlightTimer = null;
    var activeUndoBar = null;

    function isStillActive() {
      if (typeof bridge.isActive === 'function' && !bridge.isActive(reqEpoch, 'zhiyu-preset-module-detail')) {
        return false;
      }
      return !!layer.querySelector('#aiw-zhiyu-preset-module-detail-wrap');
    }

    function clearUndoBarImmediate() {
      var bar = activeUndoBar || layer.querySelector('#aiw-dream-entry-undo-toast');
      if (bar) {
        if (bar._dismissTimer) {
          global.clearTimeout(bar._dismissTimer);
          bar._dismissTimer = null;
        }
        if (bar._leaveTimer) {
          global.clearTimeout(bar._leaveTimer);
          bar._leaveTimer = null;
        }
        if (bar.parentNode) {
          bar.parentNode.removeChild(bar);
        }
      }
      activeUndoBar = null;
    }

    if (typeof bridge.registerCleanup === 'function') {
      bridge.registerCleanup(function() {
        if (typeof activeEntryDragCleanup === 'function') {
          activeEntryDragCleanup(true);
        }
        if (highlightTimer) {
          global.clearTimeout(highlightTimer);
          highlightTimer = null;
        }
        clearUndoBarImmediate();
      });
    }

    if (backBtn) {
      backBtn.addEventListener('click', function() {
        if (typeof bridge.setInitialMode === 'function') {
          bridge.setInitialMode('advanced');
        }
        bridge.popView();
      });
    }

    function isDetailPresetReadonly(presetRecord) {
      return !presetRecord || presetRecord.type === 'builtin' || presetRecord.isBuiltin === true || presetRecord.id === builtinId;
    }

    function buildEntriesByIdOrder(idOrderList, sourceEntries) {
      var entryById = {};
      for (var i = 0; i < sourceEntries.length; i++) {
        entryById[sourceEntries[i].id] = sourceEntries[i];
      }
      var ordered = [];
      var seen = {};
      for (var j = 0; j < idOrderList.length; j++) {
        var eid = String(idOrderList[j] || '').trim();
        if (eid && entryById[eid] && !seen[eid]) {
          seen[eid] = true;
          ordered.push(entryById[eid]);
        }
      }
      for (var k = 0; k < sourceEntries.length; k++) {
        var rest = sourceEntries[k];
        if (!seen[rest.id]) {
          seen[rest.id] = true;
          ordered.push(rest);
        }
      }
      return ordered;
    }

    function renderEntriesListItemsHtml(entriesList, isBuiltinPreset) {
      var totalCount = entriesList.length;
      return entriesList.map(function(entry, idx) {
        var safeEntryId = esc(entry.id);
        var safeEntryTitle = esc(entry.title || '未命名提示词');
        var summaryText = formatEntrySummary(entry.content);
        var entryEnabled = resolveEntryEnabled(store, entry);
        var entryPosOpt = getEntryInjectionOption(resolveEntryInjectionPosition(store, entry));
        var entryPrioOpt = getEntryPriorityOption(resolveEntryPriority(store, entry));
        var isFirst = idx === 0;
        var isLast = idx === totalCount - 1;
        var dragHandleHtml = !isBuiltinPreset
          ? (
            '<button type="button" class="aiw-dream-preset-module-drag-handle aiw-dream-entry-drag-handle" data-preset-entry-drag-handle="1" data-entry-id="' + safeEntryId + '" title="长按或拖动调整顺序" aria-label="长按或拖动调整「' + safeEntryTitle + '」顺序">' +
              '<svg viewBox="0 0 12 18" width="12" height="18" aria-hidden="true" focusable="false">' +
                '<circle cx="3.5" cy="3.5" r="1.45" fill="currentColor"></circle>' +
                '<circle cx="8.5" cy="3.5" r="1.45" fill="currentColor"></circle>' +
                '<circle cx="3.5" cy="9" r="1.45" fill="currentColor"></circle>' +
                '<circle cx="8.5" cy="9" r="1.45" fill="currentColor"></circle>' +
                '<circle cx="3.5" cy="14.5" r="1.45" fill="currentColor"></circle>' +
                '<circle cx="8.5" cy="14.5" r="1.45" fill="currentColor"></circle>' +
              '</svg>' +
            '</button>'
          )
          : '';
        var switchHtml = !isBuiltinPreset
          ? (
            '<label class="aiw-switch aiw-dream-preset-module-switch aiw-dream-entry-switch" data-entry-switch-wrap="1" title="' + (entryEnabled ? '关闭此提示词' : '启用此提示词') + '">' +
              '<input type="checkbox" data-entry-toggle-id="' + safeEntryId + '"' + (entryEnabled ? ' checked' : '') + ' aria-label="开启或关闭提示词「' + safeEntryTitle + '」" />' +
              '<span class="aiw-switch-track"></span>' +
            '</label>'
          )
          : '';
        var orderFooterHtml = !isBuiltinPreset
          ? (
            '<div class="aiw-dream-module-entry-footer" data-entry-order-wrap="1">' +
              '<button type="button" class="aiw-dream-preset-module-order-btn aiw-dream-entry-order-btn" data-preset-entry-move="up" data-entry-id="' + safeEntryId + '"' + (isFirst ? ' disabled' : '') + ' aria-label="上移「' + safeEntryTitle + '」">' +
                '<i class="fa-solid fa-arrow-up" aria-hidden="true"></i>' +
                '<span>上移</span>' +
              '</button>' +
              '<button type="button" class="aiw-dream-preset-module-order-btn aiw-dream-entry-order-btn" data-preset-entry-move="down" data-entry-id="' + safeEntryId + '"' + (isLast ? ' disabled' : '') + ' aria-label="下移「' + safeEntryTitle + '」">' +
                '<i class="fa-solid fa-arrow-down" aria-hidden="true"></i>' +
                '<span>下移</span>' +
              '</button>' +
            '</div>'
          )
          : '';
        return (
          '<div class="aiw-dream-module-entry-item' + (entryEnabled ? '' : ' is-disabled') + (isBuiltinPreset ? ' is-readonly' : '') + '" data-module-entry-id="' + safeEntryId + '" role="button" tabindex="0" aria-label="查看提示词「' + safeEntryTitle + '」详情">' +
            '<div class="aiw-dream-module-entry-main">' +
              dragHandleHtml +
              '<div class="aiw-dream-module-entry-info">' +
                '<div class="aiw-dream-module-entry-title-row">' +
                  '<div class="aiw-dream-module-entry-title">' + safeEntryTitle + '</div>' +
                  (!entryEnabled ? '<span class="aiw-dream-module-entry-off-badge">已关闭</span>' : '') +
                '</div>' +
                '<div class="aiw-dream-module-entry-summary">' + esc(summaryText) + '</div>' +
                '<div class="aiw-dream-module-entry-meta-row">' +
                  '<span class="aiw-dream-module-entry-meta-tag">' + esc(entryPosOpt.emoji + ' ' + entryPosOpt.shortLabel) + '</span>' +
                  '<span class="aiw-dream-module-entry-meta-tag is-priority-' + esc(entryPrioOpt.value) + '">' + esc(entryPrioOpt.emoji + ' 优先级：' + entryPrioOpt.shortLabel) + '</span>' +
                '</div>' +
              '</div>' +
              '<div class="aiw-dream-module-entry-controls">' +
                switchHtml +
                '<span class="aiw-dream-preset-item-arrow" aria-hidden="true"><i class="fa-solid fa-chevron-right"></i></span>' +
              '</div>' +
            '</div>' +
            orderFooterHtml +
          '</div>'
        );
      }).join('');
    }

    function renderPresetModuleDetailHtml(modRecord, presetRecord) {
      if (!modRecord) {
        return (
          '<div class="aiw-st-card aiw-st-pad aiw-dream-preset-center-empty">' +
            '<span class="aiw-dream-preset-center-icon" aria-hidden="true"><i class="fa-solid fa-circle-exclamation"></i></span>' +
            '<div class="aiw-dream-preset-center-slogan">未找到该提示词模块</div>' +
          '</div>'
        );
      }
      var isEnabled = modRecord.enabled === true;
      var isBuiltinPreset = isDetailPresetReadonly(presetRecord);
      var entriesList = resolveModuleEntries(store, modRecord);
      var moduleOffBannerHtml = (!isEnabled && entriesList.length > 0)
        ? '<div class="aiw-dream-module-entries-off-hint"><i class="fa-regular fa-circle-pause" aria-hidden="true"></i><span>当前所属模块已关闭，以下提示词暂不生效，原有开关状态已保留。</span></div>'
        : '';
      var entriesBodyHtml = entriesList.length > 0
        ? (
          moduleOffBannerHtml +
          '<div class="aiw-dream-module-entries-list" id="aiw-dream-module-entries-list">' +
            renderEntriesListItemsHtml(entriesList, isBuiltinPreset) +
          '</div>'
        )
        : '<div class="aiw-dream-module-entries-empty">还没有提示词条目，点击下方添加第一条提示词。</div>';
      var addEntryBtnHtml = !isBuiltinPreset
        ? (
          '<div class="aiw-dream-module-entry-add-wrap">' +
            '<button type="button" class="aiw-dream-preset-create-btn aiw-dream-module-entry-add-btn" id="aiw-dream-module-entry-create-btn">' +
              '<span>＋ 添加提示词</span>' +
            '</button>' +
          '</div>'
        )
        : '';
      var entriesCardHtml =
        '<div class="aiw-st-card aiw-dream-module-entries-card">' +
          '<div class="aiw-dream-preset-editor-group-header aiw-dream-module-injection-head">' +
            '<div class="aiw-dream-preset-editor-group-title-wrap">' +
              '<span class="aiw-dream-preset-editor-group-icon" aria-hidden="true"><i class="fa-solid fa-list-ul"></i></span>' +
              '<span class="aiw-dream-preset-editor-group-title">提示词条目</span>' +
              '<span class="aiw-dream-module-entries-count">' + entriesList.length + ' 条</span>' +
            '</div>' +
            '<button type="button" class="aiw-dream-preset-help-btn" id="aiw-dream-module-detail-entries-help" title="查看「提示词条目」说明" aria-label="查看提示词条目帮助说明">' +
              '<span class="aiw-dream-preset-help-badge" aria-hidden="true">?</span>' +
            '</button>' +
          '</div>' +
          entriesBodyHtml +
          addEntryBtnHtml +
        '</div>';
      var editActionHtml = !isBuiltinPreset
        ? (
          '<div class="aiw-dream-preset-detail-actions">' +
            '<button type="button" class="aiw-dream-preset-editor-entry-btn" id="aiw-dream-module-edit-btn">' +
              '<i class="fa-regular fa-pen-to-square" aria-hidden="true"></i>' +
              '<span>编辑模块</span>' +
            '</button>' +
          '</div>'
        )
        : '';
      return (
        '<div class="aiw-st-card aiw-st-pad aiw-dream-preset-detail-card">' +
          '<div class="aiw-dream-preset-detail-header">' +
            '<span class="aiw-dream-preset-editor-group-icon" aria-hidden="true"><i class="fa-solid fa-puzzle-piece"></i></span>' +
            '<div class="aiw-dream-preset-detail-heading">' +
              '<div class="aiw-dream-preset-detail-title-row">' +
                '<span class="aiw-dream-preset-detail-name">' + esc(modRecord.name || '未命名模块') + '</span>' +
                '<span class="aiw-dream-preset-module-status-tag ' + (isEnabled ? 'is-enabled' : 'is-off') + '">' + (isEnabled ? '已启用' : '已关闭') + '</span>' +
              '</div>' +
            '</div>' +
          '</div>' +
          '<div class="aiw-dream-preset-detail-desc-box">' +
            '<div class="aiw-dream-preset-detail-section-label">模块说明</div>' +
            '<p class="aiw-dream-preset-detail-desc">' + esc(modRecord.description || '暂无说明') + '</p>' +
          '</div>' +
        '</div>' +
        entriesCardHtml +
        editActionHtml
      );
    }

    function renderUnavailable(messageText, showRetry) {
      if (!modDetailWrapEl) return;
      modDetailWrapEl.innerHTML =
        '<div class="aiw-st-card aiw-st-pad aiw-dream-preset-center-empty" role="alert">' +
          '<span class="aiw-dream-preset-center-icon" aria-hidden="true"><i class="fa-solid fa-circle-exclamation"></i></span>' +
          '<div class="aiw-dream-preset-center-slogan">' + esc(messageText || '未找到该提示词模块') + '</div>' +
          (showRetry
            ? '<button type="button" class="aiw-st-btn-secondary" id="aiw-zhiyu-module-detail-retry-btn">重新加载</button>'
            : '') +
        '</div>';
      if (showRetry) {
        var retryBtn = modDetailWrapEl.querySelector('#aiw-zhiyu-module-detail-retry-btn');
        if (retryBtn) {
          retryBtn.addEventListener('click', function() {
            loadModuleDetailData();
          });
        }
      }
    }

    if (!modDetailWrapEl) return;

    function focusHighlightedEntryCard() {
      if (!highlightEntryId) return;
      var entriesListEl = modDetailWrapEl.querySelector('#aiw-dream-module-entries-list');
      if (!entriesListEl) return;
      var cards = entriesListEl.querySelectorAll('[data-module-entry-id]');
      var targetCard = null;
      for (var hi = 0; hi < cards.length; hi++) {
        if (String(cards[hi].getAttribute('data-module-entry-id') || '').trim() === highlightEntryId) {
          targetCard = cards[hi];
          break;
        }
      }
      if (!targetCard) return;
      highlightEntryId = '';
      targetCard.classList.add('is-just-duplicated');
      if (typeof global.requestAnimationFrame === 'function') {
        global.requestAnimationFrame(function() {
          try {
            if (typeof targetCard.scrollIntoView === 'function') {
              targetCard.scrollIntoView({ behavior: 'smooth', block: 'center' });
            }
          } catch (_scrollErr) {
            try {
              if (typeof targetCard.scrollIntoView === 'function') targetCard.scrollIntoView();
            } catch (_fallbackErr) {}
          }
        });
      }
      if (highlightTimer) {
        global.clearTimeout(highlightTimer);
      }
      highlightTimer = global.setTimeout(function() {
        highlightTimer = null;
        if (targetCard && targetCard.classList) {
          targetCard.classList.remove('is-just-duplicated');
        }
      }, 1900);
    }

    function showEntryDeleteUndoBar(undoPayload) {
      if (!undoPayload || !undoPayload.entry || !undoPayload.entry.id || !undoPayload.presetId || !undoPayload.moduleId) {
        return;
      }
      clearUndoBarImmediate();
      var undoBar = document.createElement('div');
      undoBar.id = 'aiw-dream-entry-undo-toast';
      undoBar.className = 'aiw-dream-entry-undo-toast';
      undoBar.setAttribute('role', 'status');
      undoBar.setAttribute('aria-live', 'polite');
      undoBar.innerHTML =
        '<span class="aiw-dream-entry-undo-text">提示词条目已删除</span>' +
        '<button type="button" class="aiw-dream-entry-undo-btn" id="aiw-dream-entry-undo-btn">撤销</button>';
      layer.appendChild(undoBar);
      activeUndoBar = undoBar;

      var isRestoring = false;
      var dismissed = false;

      function dismissUndoBar() {
        if (dismissed) return;
        dismissed = true;
        if (undoBar._dismissTimer) {
          global.clearTimeout(undoBar._dismissTimer);
          undoBar._dismissTimer = null;
        }
        undoBar.classList.add('is-leaving');
        undoBar._leaveTimer = global.setTimeout(function() {
          undoBar._leaveTimer = null;
          if (undoBar && undoBar.parentNode) {
            undoBar.parentNode.removeChild(undoBar);
          }
          if (activeUndoBar === undoBar) {
            activeUndoBar = null;
          }
        }, 180);
      }

      undoBar._dismissTimer = global.setTimeout(function() {
        undoBar._dismissTimer = null;
        if (!isRestoring) {
          dismissUndoBar();
        }
      }, 5000);

      var undoBtn = undoBar.querySelector('#aiw-dream-entry-undo-btn');
      if (undoBtn) {
        undoBtn.addEventListener('click', function(ev) {
          if (ev && typeof ev.stopPropagation === 'function') ev.stopPropagation();
          if (isRestoring || dismissed) return;
          if (!store || typeof store.restoreZhiyuPromptPresetModuleEntry !== 'function') {
            bridge.notifyToast('本地存储模块尚未就绪，暂时无法撤销删除');
            return;
          }
          isRestoring = true;
          entryReorderSeq++;
          if (undoBar._dismissTimer) {
            global.clearTimeout(undoBar._dismissTimer);
            undoBar._dismissTimer = null;
          }
          undoBtn.disabled = true;
          undoBtn.textContent = '恢复中…';

          entryReorderSaveChain = entryReorderSaveChain.then(function() {
            return store.restoreZhiyuPromptPresetModuleEntry(
              undoPayload.presetId,
              undoPayload.moduleId,
              undoPayload.entry,
              undoPayload.index
            ).then(function(restoreRes) {
              if (!isStillActive()) return;
              entryReorderSeq++;
              if (restoreRes && restoreRes.preset) {
                currentDetailModPreset = restoreRes.preset;
                if (typeof bridge.onPresetUpdated === 'function') {
                  bridge.onPresetUpdated(restoreRes.preset);
                }
              }
              if (restoreRes && restoreRes.module) {
                currentDetailModule = restoreRes.module;
                currentEntriesList = resolveModuleEntries(store, restoreRes.module);
                lastSavedEntryIds = currentEntriesList.map(function(e) { return e.id; });
              }
              dismissUndoBar();
              if (modDetailWrapEl && isStillActive()) {
                highlightEntryId = (restoreRes && restoreRes.entry && restoreRes.entry.id) ? restoreRes.entry.id : undoPayload.entry.id;
                modDetailWrapEl.innerHTML = renderPresetModuleDetailHtml(currentDetailModule, currentDetailModPreset);
                focusHighlightedEntryCard();
              }
              bridge.notifyToast('提示词条目已恢复');
            }).catch(function(restoreErr) {
              console.warn('[ZhiyuPreset] restore deleted entry failed:', restoreErr);
              isRestoring = false;
              if (!isStillActive()) return;
              if (undoBtn && undoBtn.parentNode) {
                undoBtn.disabled = false;
                undoBtn.textContent = '撤销';
              }
              bridge.notifyToast(String((restoreErr && restoreErr.message) || '恢复提示词条目失败，请稍后重试'));
              if (!dismissed) {
                undoBar._dismissTimer = global.setTimeout(function() {
                  undoBar._dismissTimer = null;
                  if (!isRestoring) dismissUndoBar();
                }, 3500);
              }
            });
          });
        });
      }
    }

    if (pendingUndoPayload) {
      showEntryDeleteUndoBar(pendingUndoPayload);
    }

    function renderCurrentEntriesList() {
      var entriesListEl = modDetailWrapEl.querySelector('#aiw-dream-module-entries-list');
      if (!entriesListEl) return;
      entriesListEl.innerHTML = renderEntriesListItemsHtml(currentEntriesList, isDetailPresetReadonly(currentDetailModPreset));
    }

    function animateEntriesListFlip(prevRects) {
      var entriesListEl = modDetailWrapEl.querySelector('#aiw-dream-module-entries-list');
      if (!entriesListEl || !prevRects) return;
      var cards = entriesListEl.querySelectorAll('[data-module-entry-id]');
      var animated = [];
      cards.forEach(function(card) {
        var id = card.getAttribute('data-module-entry-id');
        if (!id || typeof prevRects[id] !== 'number') return;
        var nextTop = typeof card.getBoundingClientRect === 'function' ? card.getBoundingClientRect().top : 0;
        var deltaY = prevRects[id] - nextTop;
        if (Math.abs(deltaY) > 0.5) {
          card.style.transition = 'none';
          card.style.transform = 'translate3d(0, ' + deltaY + 'px, 0)';
          animated.push(card);
        }
      });
      if (animated.length === 0) return;
      void entriesListEl.offsetHeight;
      animated.forEach(function(card) {
        card.style.transition = 'transform 0.22s cubic-bezier(0.22, 1, 0.36, 1)';
        card.style.transform = 'translate3d(0, 0, 0)';
        var cleanup = function() {
          card.style.transition = '';
          card.style.transform = '';
          card.removeEventListener('transitionend', cleanup);
        };
        card.addEventListener('transitionend', cleanup);
        global.setTimeout(cleanup, 260);
      });
    }

    function persistModuleEntriesOrder(nextEntries, prevRectsForFlip) {
      if (!Array.isArray(nextEntries) || nextEntries.length === 0) return;
      if (isDetailPresetReadonly(currentDetailModPreset) || !currentDetailModule || !currentDetailModule.id) {
        return;
      }
      var nextIds = nextEntries.map(function(e) { return e.id; });
      var requestSeq = ++entryReorderSeq;
      var targetPid = currentDetailModPreset.id;
      var targetMid = currentDetailModule.id;

      currentEntriesList = nextEntries.slice();
      currentDetailModule = Object.assign({}, currentDetailModule, {
        entries: currentEntriesList.slice()
      });
      renderCurrentEntriesList();
      if (prevRectsForFlip) {
        animateEntriesListFlip(prevRectsForFlip);
      }

      if (!store || typeof store.reorderZhiyuPromptPresetModuleEntries !== 'function') {
        currentEntriesList = buildEntriesByIdOrder(lastSavedEntryIds, currentEntriesList);
        currentDetailModule = Object.assign({}, currentDetailModule, {
          entries: currentEntriesList.slice()
        });
        renderCurrentEntriesList();
        bridge.notifyToast('本地存储模块尚未就绪，已恢复原顺序');
        return;
      }

      entryReorderSaveChain = entryReorderSaveChain.then(function() {
        if (requestSeq !== entryReorderSeq) {
          return;
        }
        return store.reorderZhiyuPromptPresetModuleEntries(targetPid, targetMid, nextIds).then(function(res) {
          if (res && Array.isArray(res.entries)) {
            lastSavedEntryIds = res.entries.map(function(e) { return e.id; });
          } else {
            lastSavedEntryIds = nextIds.slice();
          }
          if (res && res.preset) {
            currentDetailModPreset = res.preset;
            if (typeof bridge.onPresetUpdated === 'function') {
              bridge.onPresetUpdated(res.preset);
            }
          }
          if (requestSeq === entryReorderSeq && res && res.module) {
            currentDetailModule = res.module;
            currentEntriesList = resolveModuleEntries(store, res.module);
          }
        }).catch(function(orderErr) {
          console.warn('[ZhiyuPreset] reorder module entries failed:', orderErr);
          if (requestSeq === entryReorderSeq) {
            currentEntriesList = buildEntriesByIdOrder(lastSavedEntryIds, currentEntriesList);
            if (currentDetailModule) {
              currentDetailModule = Object.assign({}, currentDetailModule, {
                entries: currentEntriesList.slice()
              });
            }
            if (isStillActive() && layer.querySelector('#aiw-dream-module-entries-list')) {
              renderCurrentEntriesList();
            }
            bridge.notifyToast(String((orderErr && orderErr.message) || '保存排序失败，已恢复原顺序'));
          }
        });
      });
    }

    function findEntryScrollableAncestor(el) {
      var curr = el ? el.parentElement : null;
      while (curr && curr !== document.body) {
        var st = typeof global.getComputedStyle === 'function' ? global.getComputedStyle(curr) : null;
        var oy = st && st.overflowY;
        if ((oy === 'auto' || oy === 'scroll') && curr.scrollHeight > curr.clientHeight + 2) {
          return curr;
        }
        curr = curr.parentElement;
      }
      return null;
    }

    function getDomEntryIds(entriesListEl) {
      if (!entriesListEl) return [];
      var cards = entriesListEl.querySelectorAll('[data-module-entry-id]');
      var ids = [];
      cards.forEach(function(c) {
        var id = String(c.getAttribute('data-module-entry-id') || '').trim();
        if (id) ids.push(id);
      });
      return ids;
    }

    modDetailWrapEl.addEventListener('pointerdown', function(ev) {
      var handleEl = ev.target && ev.target.closest ? ev.target.closest('[data-preset-entry-drag-handle]') : null;
      if (!handleEl) return;
      if (ev.pointerType === 'mouse' && ev.button !== 0) return;
      if (isDetailPresetReadonly(currentDetailModPreset)) return;
      if (!Array.isArray(currentEntriesList) || currentEntriesList.length <= 1) return;
      var entriesListEl = modDetailWrapEl.querySelector('#aiw-dream-module-entries-list');
      if (!entriesListEl) return;
      var cardEl = handleEl.closest('[data-module-entry-id]');
      if (!cardEl || cardEl.parentElement !== entriesListEl) return;

      if (typeof activeEntryDragCleanup === 'function') {
        activeEntryDragCleanup(true);
      }

      if (typeof ev.stopPropagation === 'function') ev.stopPropagation();
      if (ev.pointerType === 'mouse' && typeof ev.preventDefault === 'function') {
        ev.preventDefault();
      }

      var pointerId = ev.pointerId;
      var startClientY = ev.clientY;
      var lastClientY = ev.clientY;
      var cardRect = typeof cardEl.getBoundingClientRect === 'function' ? cardEl.getBoundingClientRect() : { top: 0, height: 64 };
      var pointerOffsetY = startClientY - cardRect.top;
      var cardHeight = cardRect.height;
      var initialOrderIds = getDomEntryIds(entriesListEl);
      var scrollParent = findEntryScrollableAncestor(entriesListEl);
      var started = false;
      var holdTimer = null;
      var autoScrollRaf = 0;

      try {
        if (typeof handleEl.setPointerCapture === 'function') {
          handleEl.setPointerCapture(pointerId);
        }
      } catch (_capErr) {}

      function updateDraggedEntryPosition() {
        if (!started || !isStillActive()) return;
        var listTop = typeof entriesListEl.getBoundingClientRect === 'function' ? entriesListEl.getBoundingClientRect().top : 0;
        var naturalTop = listTop + (Number(cardEl.offsetTop) || 0);
        var desiredTop = lastClientY - pointerOffsetY;
        var dy = desiredTop - naturalTop;
        cardEl.style.transform = 'translate3d(0, ' + dy + 'px, 0) scale(1.018)';

        var desiredMidY = desiredTop + cardHeight / 2;
        var cards = Array.prototype.slice.call(entriesListEl.querySelectorAll('[data-module-entry-id]'));
        var currIdx = cards.indexOf(cardEl);
        if (currIdx < 0) return;

        var swapped = false;
        if (currIdx > 0) {
          var prevCard = cards[currIdx - 1];
          var prevRect = typeof prevCard.getBoundingClientRect === 'function' ? prevCard.getBoundingClientRect() : { top: 0, height: 64 };
          if (desiredMidY < prevRect.top + prevRect.height / 2) {
            var beforeTopsUp = {};
            cards.forEach(function(c) {
              if (c !== cardEl) beforeTopsUp[c.getAttribute('data-module-entry-id')] = typeof c.getBoundingClientRect === 'function' ? c.getBoundingClientRect().top : 0;
            });
            entriesListEl.insertBefore(cardEl, prevCard);
            swapped = true;
            cards.forEach(function(c) {
              if (c === cardEl) return;
              var cid = c.getAttribute('data-module-entry-id');
              var cTop = typeof c.getBoundingClientRect === 'function' ? c.getBoundingClientRect().top : 0;
              var diff = (beforeTopsUp[cid] || 0) - cTop;
              if (Math.abs(diff) > 0.5) {
                c.style.transition = 'none';
                c.style.transform = 'translate3d(0, ' + diff + 'px, 0)';
                void c.offsetHeight;
                c.style.transition = 'transform 0.2s cubic-bezier(0.22, 1, 0.36, 1)';
                c.style.transform = 'translate3d(0, 0, 0)';
              }
            });
          }
        }
        if (!swapped && currIdx < cards.length - 1) {
          var nextCard = cards[currIdx + 1];
          var nextRect = typeof nextCard.getBoundingClientRect === 'function' ? nextCard.getBoundingClientRect() : { top: 0, height: 64 };
          if (desiredMidY > nextRect.top + nextRect.height / 2) {
            var beforeTopsDown = {};
            cards.forEach(function(c) {
              if (c !== cardEl) beforeTopsDown[c.getAttribute('data-module-entry-id')] = typeof c.getBoundingClientRect === 'function' ? c.getBoundingClientRect().top : 0;
            });
            entriesListEl.insertBefore(cardEl, nextCard.nextSibling);
            swapped = true;
            cards.forEach(function(c) {
              if (c === cardEl) return;
              var cid = c.getAttribute('data-module-entry-id');
              var cTop = typeof c.getBoundingClientRect === 'function' ? c.getBoundingClientRect().top : 0;
              var diff = (beforeTopsDown[cid] || 0) - cTop;
              if (Math.abs(diff) > 0.5) {
                c.style.transition = 'none';
                c.style.transform = 'translate3d(0, ' + diff + 'px, 0)';
                void c.offsetHeight;
                c.style.transition = 'transform 0.2s cubic-bezier(0.22, 1, 0.36, 1)';
                c.style.transform = 'translate3d(0, 0, 0)';
              }
            });
          }
        }

        if (swapped) {
          var updatedListTop = typeof entriesListEl.getBoundingClientRect === 'function' ? entriesListEl.getBoundingClientRect().top : 0;
          var updatedNaturalTop = updatedListTop + (Number(cardEl.offsetTop) || 0);
          var nextDy = desiredTop - updatedNaturalTop;
          cardEl.style.transform = 'translate3d(0, ' + nextDy + 'px, 0) scale(1.018)';
        }
      }

      function runAutoScrollStep() {
        autoScrollRaf = 0;
        if (!started || !scrollParent || !isStillActive()) return;
        var parentRect = scrollParent.getBoundingClientRect();
        var edge = 56;
        var scrollDelta = 0;
        if (lastClientY < parentRect.top + edge) {
          scrollDelta = -Math.max(4, Math.round((parentRect.top + edge - lastClientY) * 0.22));
        } else if (lastClientY > parentRect.bottom - edge) {
          scrollDelta = Math.max(4, Math.round((lastClientY - (parentRect.bottom - edge)) * 0.22));
        }
        if (scrollDelta !== 0) {
          var prevScrollTop = scrollParent.scrollTop;
          scrollParent.scrollTop += scrollDelta;
          if (scrollParent.scrollTop !== prevScrollTop) {
            updateDraggedEntryPosition();
          }
          if (typeof global.requestAnimationFrame === 'function') {
            autoScrollRaf = global.requestAnimationFrame(runAutoScrollStep);
          }
        }
      }

      function activateDrag() {
        if (started || !isStillActive()) return;
        started = true;
        entriesListEl.classList.add('is-reordering');
        cardEl.classList.add('is-dragging');
        updateDraggedEntryPosition();
      }

      holdTimer = global.setTimeout(function() {
        holdTimer = null;
        activateDrag();
      }, 110);

      function handleTouchMoveGuard(touchEv) {
        if (touchEv && touchEv.cancelable && typeof touchEv.preventDefault === 'function') {
          touchEv.preventDefault();
        }
      }

      function handlePointerMove(moveEv) {
        if (moveEv.pointerId !== pointerId) return;
        lastClientY = moveEv.clientY;
        if (!started && Math.abs(lastClientY - startClientY) >= 4) {
          if (holdTimer) {
            global.clearTimeout(holdTimer);
            holdTimer = null;
          }
          activateDrag();
        }
        if (started) {
          if (moveEv.cancelable && typeof moveEv.preventDefault === 'function') {
            moveEv.preventDefault();
          }
          updateDraggedEntryPosition();
          if (scrollParent && !autoScrollRaf && typeof global.requestAnimationFrame === 'function') {
            var parentRect = scrollParent.getBoundingClientRect();
            if (lastClientY < parentRect.top + 56 || lastClientY > parentRect.bottom - 56) {
              autoScrollRaf = global.requestAnimationFrame(runAutoScrollStep);
            }
          }
        }
      }

      function finishDrag(isCancel) {
        if (holdTimer) {
          global.clearTimeout(holdTimer);
          holdTimer = null;
        }
        if (autoScrollRaf && typeof global.cancelAnimationFrame === 'function') {
          global.cancelAnimationFrame(autoScrollRaf);
          autoScrollRaf = 0;
        }
        global.removeEventListener('pointermove', handlePointerMove);
        global.removeEventListener('pointerup', handlePointerUp);
        global.removeEventListener('pointercancel', handlePointerCancel);
        global.removeEventListener('touchmove', handleTouchMoveGuard, { passive: false });
        activeEntryDragCleanup = null;

        try {
          if (typeof handleEl.releasePointerCapture === 'function' && handleEl.hasPointerCapture && handleEl.hasPointerCapture(pointerId)) {
            handleEl.releasePointerCapture(pointerId);
          }
        } catch (_relErr) {}

        suppressEntryCardClickUntil = Date.now() + 300;
        var wasStarted = started;
        started = false;

        var finalOrderIds = wasStarted ? getDomEntryIds(entriesListEl) : initialOrderIds;
        entriesListEl.classList.remove('is-reordering');
        var allCards = entriesListEl.querySelectorAll('[data-module-entry-id]');
        allCards.forEach(function(c) {
          c.classList.remove('is-dragging');
          c.style.transition = '';
          c.style.transform = '';
        });

        if (isCancel) {
          if (wasStarted && isStillActive()) {
            renderCurrentEntriesList();
          }
          return;
        }

        if (wasStarted) {
          var changed = finalOrderIds.length === initialOrderIds.length && finalOrderIds.some(function(id, i) {
            return id !== initialOrderIds[i];
          });
          if (changed) {
            var nextEntries = buildEntriesByIdOrder(finalOrderIds, currentEntriesList);
            persistModuleEntriesOrder(nextEntries, null);
          }
        }
      }

      function handlePointerUp(upEv) {
        if (upEv.pointerId !== pointerId) return;
        finishDrag(false);
      }

      function handlePointerCancel(cancelEv) {
        if (cancelEv.pointerId !== pointerId) return;
        finishDrag(true);
      }

      activeEntryDragCleanup = finishDrag;
      global.addEventListener('pointermove', handlePointerMove, { passive: false });
      global.addEventListener('pointerup', handlePointerUp);
      global.addEventListener('pointercancel', handlePointerCancel);
      global.addEventListener('touchmove', handleTouchMoveGuard, { passive: false });
    });

    function openEntryDetailById(entryId) {
      if (!entryId || !currentDetailModule) return;
      var entriesList = currentEntriesList.length > 0 ? currentEntriesList : resolveModuleEntries(store, currentDetailModule);
      var matchedEntry = null;
      for (var ei = 0; ei < entriesList.length; ei++) {
        if (entriesList[ei].id === entryId) {
          matchedEntry = entriesList[ei];
          break;
        }
      }
      if (typeof bridge.openEntryDetail === 'function') {
        bridge.openEntryDetail(currentDetailModPreset, currentDetailModule, matchedEntry || { id: entryId });
      }
    }

    modDetailWrapEl.addEventListener('click', function(ev) {
      var moveBtn = ev.target && ev.target.closest ? ev.target.closest('[data-preset-entry-move]') : null;
      if (moveBtn) {
        if (typeof ev.stopPropagation === 'function') ev.stopPropagation();
        if (moveBtn.disabled || isDetailPresetReadonly(currentDetailModPreset)) return;
        var moveDir = String(moveBtn.getAttribute('data-preset-entry-move') || '').trim();
        var moveEntryId = String(moveBtn.getAttribute('data-entry-id') || '').trim();
        if (!moveEntryId || (moveDir !== 'up' && moveDir !== 'down')) return;
        var currIndex = -1;
        for (var idx = 0; idx < currentEntriesList.length; idx++) {
          if (currentEntriesList[idx].id === moveEntryId) {
            currIndex = idx;
            break;
          }
        }
        if (currIndex < 0) return;
        var targetIndex = moveDir === 'up' ? currIndex - 1 : currIndex + 1;
        if (targetIndex < 0 || targetIndex >= currentEntriesList.length) return;

        var entriesListEl = modDetailWrapEl.querySelector('#aiw-dream-module-entries-list');
        var prevRects = {};
        if (entriesListEl) {
          entriesListEl.querySelectorAll('[data-module-entry-id]').forEach(function(c) {
            var cid = c.getAttribute('data-module-entry-id');
            if (cid && typeof c.getBoundingClientRect === 'function') {
              prevRects[cid] = c.getBoundingClientRect().top;
            }
          });
        }

        var nextEntries = currentEntriesList.slice();
        var temp = nextEntries[currIndex];
        nextEntries[currIndex] = nextEntries[targetIndex];
        nextEntries[targetIndex] = temp;
        persistModuleEntriesOrder(nextEntries, prevRects);
        return;
      }

      if (Date.now() < suppressEntryCardClickUntil) {
        return;
      }
      if (
        ev.target &&
        ev.target.closest &&
        (
          ev.target.closest('[data-entry-switch-wrap]') ||
          ev.target.closest('[data-entry-toggle-id]') ||
          ev.target.closest('[data-preset-entry-drag-handle]') ||
          ev.target.closest('[data-entry-order-wrap]')
        )
      ) {
        return;
      }
      var entriesHelpBtn = ev.target && ev.target.closest ? ev.target.closest('#aiw-dream-module-detail-entries-help') : null;
      if (entriesHelpBtn) {
        if (typeof ev.stopPropagation === 'function') ev.stopPropagation();
        openModuleEntriesHelpModal(bridge);
        return;
      }
      var addEntryBtn = ev.target && ev.target.closest ? ev.target.closest('#aiw-dream-module-entry-create-btn') : null;
      if (addEntryBtn) {
        if (isDetailPresetReadonly(currentDetailModPreset)) {
          bridge.notifyToast('内置默认预设不支持添加提示词');
          return;
        }
        if (!currentDetailModule || !currentDetailModule.id) {
          bridge.notifyToast('未找到对应的提示词模块');
          return;
        }
        if (typeof bridge.openEntryCreate === 'function') {
          bridge.openEntryCreate(currentDetailModPreset, currentDetailModule);
        }
        return;
      }
      var entryItemEl = ev.target && ev.target.closest ? ev.target.closest('[data-module-entry-id]') : null;
      if (entryItemEl) {
        var entryId = String(entryItemEl.getAttribute('data-module-entry-id') || '').trim();
        openEntryDetailById(entryId);
        return;
      }
      var editModBtn = ev.target && ev.target.closest ? ev.target.closest('#aiw-dream-module-edit-btn') : null;
      if (!editModBtn) return;
      if (isDetailPresetReadonly(currentDetailModPreset)) {
        bridge.notifyToast('内置默认预设不支持编辑');
        return;
      }
      if (!currentDetailModule || !currentDetailModule.id) {
        bridge.notifyToast('未找到可编辑的提示词模块');
        return;
      }
      if (typeof bridge.openModuleEdit === 'function') {
        bridge.openModuleEdit(currentDetailModPreset, currentDetailModule);
      }
    });

    modDetailWrapEl.addEventListener('keydown', function(ev) {
      if (ev.key !== 'Enter' && ev.key !== ' ') return;
      if (
        ev.target &&
        ev.target.closest &&
        (
          ev.target.closest('[data-entry-switch-wrap]') ||
          ev.target.closest('[data-entry-toggle-id]') ||
          ev.target.closest('[data-preset-entry-drag-handle]') ||
          ev.target.closest('[data-entry-order-wrap]')
        )
      ) {
        return;
      }
      var entryItemEl = ev.target && ev.target.closest ? ev.target.closest('[data-module-entry-id]') : null;
      if (!entryItemEl) return;
      if (typeof ev.preventDefault === 'function') ev.preventDefault();
      var entryId = String(entryItemEl.getAttribute('data-module-entry-id') || '').trim();
      openEntryDetailById(entryId);
    });

    modDetailWrapEl.addEventListener('change', async function(ev) {
      var toggleInput = ev.target && ev.target.closest ? ev.target.closest('[data-entry-toggle-id]') : null;
      if (!toggleInput) return;
      var entryId = String(toggleInput.getAttribute('data-entry-toggle-id') || '').trim();
      if (!entryId) return;
      var nextEnabled = !!toggleInput.checked;
      if (isDetailPresetReadonly(currentDetailModPreset)) {
        toggleInput.checked = !nextEnabled;
        bridge.notifyToast('内置默认预设不支持修改条目开关');
        return;
      }
      if (!currentDetailModule || !currentDetailModule.id) {
        toggleInput.checked = !nextEnabled;
        return;
      }
      if (entryToggleBusyMap[entryId]) {
        toggleInput.checked = !nextEnabled;
        return;
      }
      if (!store || typeof store.setZhiyuPromptPresetModuleEntryEnabled !== 'function') {
        toggleInput.checked = !nextEnabled;
        bridge.notifyToast('本地存储模块尚未就绪，暂时无法保存开关状态');
        return;
      }
      entryToggleBusyMap[entryId] = true;
      toggleInput.disabled = true;
      var cardEl = toggleInput.closest('[data-module-entry-id]');
      var switchWrap = toggleInput.closest('[data-entry-switch-wrap]');
      if (cardEl) {
        cardEl.classList.toggle('is-disabled', !nextEnabled);
        var titleRowEl = cardEl.querySelector('.aiw-dream-module-entry-title-row');
        if (titleRowEl) {
          var existingBadge = titleRowEl.querySelector('.aiw-dream-module-entry-off-badge');
          if (!nextEnabled && !existingBadge) {
            var offSpan = document.createElement('span');
            offSpan.className = 'aiw-dream-module-entry-off-badge';
            offSpan.textContent = '已关闭';
            titleRowEl.appendChild(offSpan);
          } else if (nextEnabled && existingBadge) {
            existingBadge.remove();
          }
        }
      }
      if (switchWrap) {
        switchWrap.setAttribute('title', nextEnabled ? '关闭此提示词' : '启用此提示词');
      }
      try {
        var res = await store.setZhiyuPromptPresetModuleEntryEnabled(
          currentDetailModPreset.id,
          currentDetailModule.id,
          entryId,
          nextEnabled
        );
        if (!isStillActive()) return;
        if (res && res.preset) {
          currentDetailModPreset = res.preset;
          if (typeof bridge.onPresetUpdated === 'function') {
            bridge.onPresetUpdated(res.preset);
          }
        }
        if (res && res.entry) {
          currentEntriesList = currentEntriesList.map(function(item) {
            return item.id === entryId ? Object.assign({}, item, { enabled: nextEnabled, updatedAt: res.entry.updatedAt }) : item;
          });
        }
        if (res && res.module) {
          currentDetailModule = Object.assign({}, res.module, {
            entries: buildEntriesByIdOrder(
              currentEntriesList.map(function(item) { return item.id; }),
              resolveModuleEntries(store, res.module)
            )
          });
          currentEntriesList = resolveModuleEntries(store, currentDetailModule);
        }
      } catch (toggleErr) {
        if (!isStillActive()) return;
        toggleInput.checked = !nextEnabled;
        if (cardEl) {
          cardEl.classList.toggle('is-disabled', nextEnabled);
          var revertTitleRow = cardEl.querySelector('.aiw-dream-module-entry-title-row');
          if (revertTitleRow) {
            var revertBadge = revertTitleRow.querySelector('.aiw-dream-module-entry-off-badge');
            if (nextEnabled && !revertBadge) {
              var revertSpan = document.createElement('span');
              revertSpan.className = 'aiw-dream-module-entry-off-badge';
              revertSpan.textContent = '已关闭';
              revertTitleRow.appendChild(revertSpan);
            } else if (!nextEnabled && revertBadge) {
              revertBadge.remove();
            }
          }
        }
        if (switchWrap) {
          switchWrap.setAttribute('title', !nextEnabled ? '关闭此提示词' : '启用此提示词');
        }
        bridge.notifyToast(String((toggleErr && toggleErr.message) || '更新开关状态失败，请稍后重试'));
      } finally {
        entryToggleBusyMap[entryId] = false;
        if (toggleInput) toggleInput.disabled = false;
      }
    });

    function loadModuleDetailData() {
      if (!targetModPresetId || !targetModuleId) {
        renderUnavailable('未找到该提示词模块', false);
        return;
      }
      if (!store || typeof store.getZhiyuPromptPreset !== 'function') {
        renderUnavailable('本地存储模块尚未就绪', false);
        return;
      }
      modDetailWrapEl.innerHTML =
        '<div class="aiw-st-card aiw-st-pad aiw-dream-preset-center-empty">' +
          '<div class="aiw-dream-preset-center-slogan">正在加载模块详情…</div>' +
        '</div>';
      loadMigratedZhiyuPreset(store, targetModPresetId, builtinId).then(function(foundPreset) {
        if (!isStillActive()) return;
        if (entryReorderSeq > 0) return;
        if (!foundPreset) {
          currentDetailModPreset = null;
          currentDetailModule = null;
          currentEntriesList = [];
          lastSavedEntryIds = [];
          renderUnavailable('未找到该自定义预设', false);
          return;
        }
        currentDetailModPreset = foundPreset;
        if (modDetailSubtitleEl) {
          modDetailSubtitleEl.textContent = String(foundPreset.name || '自定义预设');
        }
        var matched = findModuleInPreset(store, foundPreset, targetModuleId);
        currentDetailModule = matched;
        currentEntriesList = currentDetailModule ? resolveModuleEntries(store, currentDetailModule) : [];
        lastSavedEntryIds = currentEntriesList.map(function(e) { return e.id; });
        modDetailWrapEl.innerHTML = renderPresetModuleDetailHtml(currentDetailModule, foundPreset);
        focusHighlightedEntryCard();
      }).catch(function(err) {
        console.warn('[ZhiyuPreset] load module detail failed:', err);
        if (!isStillActive()) return;
        renderUnavailable('加载模块详情失败，请重试', true);
      });
    }

    loadModuleDetailData();
  }

  // ===== 视图 E：添加提示词条目（zhiyu-preset-module-entry-create） =====
  function renderEntryCreateViewHtml(options) {
    var opts = options && typeof options === 'object' ? options : {};
    return renderSubViewShellHtml({
      title: '添加提示词',
      subtitle: opts.presetName || '自定义预设',
      backBtnId: 'aiw-zhiyu-preset-module-entry-create-back',
      backLabel: '返回模块详情',
      wrapId: 'aiw-zhiyu-preset-module-entry-create-wrap',
      loadingText: '正在加载模块信息…',
      escapeHtml: opts.escapeHtml
    });
  }

  function mountEntryCreateView(layer, bridge) {
    if (!layer || !bridge) return;
    var esc = typeof bridge.escapeHtml === 'function' ? bridge.escapeHtml : defaultEscapeHtml;
    var store = typeof bridge.getStorage === 'function' ? bridge.getStorage() : global.AiWorkspaceStorage;
    var entryCreateWrapEl = layer.querySelector('#aiw-zhiyu-preset-module-entry-create-wrap');
    var entryCreateSubtitleEl = layer.querySelector('#aiw-zhiyu-preset-topbar-subtitle');
    var backBtn = layer.querySelector('#aiw-zhiyu-preset-module-entry-create-back');
    var builtinId = (store && store.BUILTIN_ZHIYU_PROMPT_PRESET_ID) || 'builtin_default_zhiyu_preset';
    var targetEntryPresetId = String(bridge.getPresetId ? bridge.getPresetId() : '').trim();
    var targetEntryModuleId = String(bridge.getModuleId ? bridge.getModuleId() : '').trim();
    var reqEpoch = typeof bridge.getEpoch === 'function' ? bridge.getEpoch() : 0;

    var dirtyChecker = null;
    var isSubmittingEntry = false;

    function isStillActive() {
      if (typeof bridge.isActive === 'function' && !bridge.isActive(reqEpoch, 'zhiyu-preset-module-entry-create')) {
        return false;
      }
      return !!layer.querySelector('#aiw-zhiyu-preset-module-entry-create-wrap');
    }

    if (backBtn) {
      backBtn.addEventListener('click', function() {
        if (isSubmittingEntry) return;
        if (typeof dirtyChecker === 'function' && dirtyChecker()) {
          bridge.showConfirmModal(
            '放弃未保存的修改？',
            '当前提示词条目尚未保存，离开后填写内容将不会保留。',
            '放弃修改',
            true,
            function() {
              bridge.popView();
            }
          );
          return;
        }
        bridge.popView();
      });
    }

    function renderUnavailable(messageText, showRetry) {
      if (!entryCreateWrapEl) return;
      dirtyChecker = null;
      entryCreateWrapEl.innerHTML =
        '<div class="aiw-st-card aiw-st-pad aiw-dream-preset-center-empty" role="alert">' +
          '<span class="aiw-dream-preset-center-icon" aria-hidden="true"><i class="fa-solid fa-circle-exclamation"></i></span>' +
          '<div class="aiw-dream-preset-center-slogan">' + esc(messageText || '当前模块暂不支持添加提示词') + '</div>' +
          (showRetry
            ? '<button type="button" class="aiw-st-btn-secondary" id="aiw-zhiyu-entry-create-retry-btn">重新加载</button>'
            : '') +
        '</div>';
      if (showRetry) {
        var retryBtn = entryCreateWrapEl.querySelector('#aiw-zhiyu-entry-create-retry-btn');
        if (retryBtn) {
          retryBtn.addEventListener('click', function() {
            loadDataForEntryCreate();
          });
        }
      }
    }

    function mountEntryCreateForm(presetRecord, modRecord) {
      if (!entryCreateWrapEl || !isStillActive()) return;
      if (!presetRecord || presetRecord.type === 'builtin' || presetRecord.isBuiltin === true || presetRecord.id === builtinId) {
        renderUnavailable('内置的默认知屿预设不支持添加提示词', false);
        return;
      }
      if (!modRecord || !modRecord.id) {
        renderUnavailable('未找到对应的提示词模块', false);
        return;
      }
      var targetPreset = presetRecord;
      var targetMod = modRecord;
      var selectedInjectionPos = 'preset';
      var selectedPriority = 'normal';
      if (entryCreateSubtitleEl) {
        entryCreateSubtitleEl.textContent = String(targetPreset.name || '自定义预设') + ' · ' + String(targetMod.name || '提示词模块');
      }

      var injectionCardsHtml = ENTRY_INJECTION_OPTIONS.map(function(opt) {
        var isSelected = opt.value === selectedInjectionPos;
        return (
          '<button type="button" class="aiw-dream-preset-style-card' + (isSelected ? ' is-selected' : '') + '" data-create-entry-pos="' + esc(opt.value) + '" role="radio" aria-checked="' + (isSelected ? 'true' : 'false') + '">' +
            '<div class="aiw-dream-preset-style-card-top">' +
              '<div class="aiw-dream-preset-style-card-title-wrap">' +
                '<span class="aiw-dream-preset-style-emoji" aria-hidden="true">' + esc(opt.emoji) + '</span>' +
                '<span class="aiw-dream-preset-style-title">' + esc(opt.label) + '</span>' +
              '</div>' +
              '<span class="aiw-dream-preset-style-radio" aria-hidden="true"></span>' +
            '</div>' +
            '<p class="aiw-dream-preset-style-desc">' + esc(opt.desc) + '</p>' +
            '<p class="aiw-dream-preset-style-suitable">' + esc(opt.suitable) + '</p>' +
          '</button>'
        );
      }).join('');

      var priorityCardsHtml = ENTRY_PRIORITY_OPTIONS.map(function(opt) {
        var isSelected = opt.value === selectedPriority;
        return (
          '<button type="button" class="aiw-dream-preset-style-card' + (isSelected ? ' is-selected' : '') + '" data-create-entry-priority="' + esc(opt.value) + '" role="radio" aria-checked="' + (isSelected ? 'true' : 'false') + '">' +
            '<div class="aiw-dream-preset-style-card-top">' +
              '<div class="aiw-dream-preset-style-card-title-wrap">' +
                '<span class="aiw-dream-preset-style-emoji" aria-hidden="true">' + esc(opt.emoji) + '</span>' +
                '<span class="aiw-dream-preset-style-title">' + esc(opt.label) + '</span>' +
              '</div>' +
              '<span class="aiw-dream-preset-style-radio" aria-hidden="true"></span>' +
            '</div>' +
            '<p class="aiw-dream-preset-style-desc">' + esc(opt.desc) + '</p>' +
          '</button>'
        );
      }).join('');

      entryCreateWrapEl.innerHTML =
        '<form class="aiw-dream-preset-create-form aiw-dream-preset-module-create-form" id="aiw-dream-module-entry-form" novalidate>' +
          '<div class="aiw-st-card aiw-st-pad aiw-dream-preset-form-card">' +
            '<div class="aiw-dream-module-entry-parent-badge">' +
              '<i class="fa-solid fa-puzzle-piece" aria-hidden="true"></i>' +
              '<span>所属模块：' + esc(targetMod.name || '未命名模块') + '</span>' +
            '</div>' +
            '<div class="aiw-dream-preset-field">' +
              '<div class="aiw-dream-preset-label-row">' +
                '<label class="aiw-dream-preset-label" for="aiw-dream-entry-title-input">' +
                  '条目标题 <span class="aiw-dream-preset-required" aria-hidden="true">*</span>' +
                '</label>' +
                '<span class="aiw-dream-preset-counter" id="aiw-dream-entry-title-count">0 / 50</span>' +
              '</div>' +
              '<input type="text" class="aiw-field-input aiw-dream-preset-input" id="aiw-dream-entry-title-input" maxlength="50" autocomplete="off" placeholder="例如：角色性格一致性" value="" />' +
              '<div class="aiw-dream-preset-error" id="aiw-dream-entry-title-error" role="alert" hidden></div>' +
            '</div>' +
            '<div class="aiw-dream-preset-field">' +
              '<div class="aiw-dream-preset-label-row">' +
                '<label class="aiw-dream-preset-label" for="aiw-dream-entry-content-input">' +
                  '提示词内容 <span class="aiw-dream-preset-required" aria-hidden="true">*</span>' +
                '</label>' +
                '<button type="button" class="aiw-dream-preset-help-btn" id="aiw-dream-entry-content-help-btn" title="查看「如何编写提示词？」" aria-label="查看如何编写提示词帮助说明">' +
                  '<span class="aiw-dream-preset-help-badge" aria-hidden="true">?</span>' +
                '</button>' +
              '</div>' +
              '<div class="aiw-dream-var-toolbar" role="toolbar" aria-label="织梦变量快捷插入">' +
                '<button type="button" class="aiw-dream-var-insert-trigger" id="aiw-dream-entry-create-var-btn">' +
                  '<i class="fa-solid fa-code" aria-hidden="true"></i>' +
                  '<span>插入变量</span>' +
                '</button>' +
                '<button type="button" class="aiw-dream-preset-help-btn aiw-dream-var-help-btn" id="aiw-dream-entry-create-var-help-btn" title="查看「什么是织梦变量？」" aria-label="查看什么是织梦变量帮助说明">' +
                  '<span class="aiw-dream-preset-help-badge" aria-hidden="true">?</span>' +
                '</button>' +
              '</div>' +
              '<textarea class="aiw-field-input aiw-dream-preset-textarea aiw-dream-module-content-textarea" id="aiw-dream-entry-content-input" maxlength="10000" rows="8" placeholder="在这里写下希望 AI 遵循的创作规则……"></textarea>' +
              '<div class="aiw-dream-module-content-foot">' +
                '<div class="aiw-dream-preset-error" id="aiw-dream-entry-content-error" role="alert" hidden></div>' +
                '<span class="aiw-dream-preset-counter aiw-dream-module-content-counter" id="aiw-dream-entry-content-count">0 / 10000</span>' +
              '</div>' +
            '</div>' +
            '<div class="aiw-dream-preset-form-error" id="aiw-dream-entry-form-error" role="alert" hidden></div>' +
          '</div>' +
          '<div class="aiw-st-card aiw-dream-preset-editor-group-card aiw-dream-entry-create-setting-card">' +
            '<div class="aiw-dream-preset-editor-group-header">' +
              '<div class="aiw-dream-preset-editor-group-title-wrap">' +
                '<span class="aiw-dream-preset-editor-group-icon" aria-hidden="true"><i class="fa-solid fa-location-dot"></i></span>' +
                '<span class="aiw-dream-preset-editor-group-title">注入位置</span>' +
              '</div>' +
              '<button type="button" class="aiw-dream-preset-help-btn" id="aiw-dream-entry-create-injection-help" title="查看「注入位置」说明" aria-label="查看注入位置帮助说明">' +
                '<span class="aiw-dream-preset-help-badge" aria-hidden="true">?</span>' +
              '</button>' +
            '</div>' +
            '<div class="aiw-dream-preset-style-list" role="radiogroup" aria-label="新条目注入位置">' +
              injectionCardsHtml +
            '</div>' +
          '</div>' +
          '<div class="aiw-st-card aiw-dream-preset-editor-group-card aiw-dream-entry-create-setting-card">' +
            '<div class="aiw-dream-preset-editor-group-header">' +
              '<div class="aiw-dream-preset-editor-group-title-wrap">' +
                '<span class="aiw-dream-preset-editor-group-icon" aria-hidden="true"><i class="fa-solid fa-flag"></i></span>' +
                '<span class="aiw-dream-preset-editor-group-title">规则优先级</span>' +
              '</div>' +
              '<button type="button" class="aiw-dream-preset-help-btn" id="aiw-dream-entry-create-priority-help" title="查看「规则优先级」说明" aria-label="查看规则优先级帮助说明">' +
                '<span class="aiw-dream-preset-help-badge" aria-hidden="true">?</span>' +
              '</button>' +
            '</div>' +
            '<div class="aiw-dream-preset-style-list" role="radiogroup" aria-label="新条目规则优先级">' +
              priorityCardsHtml +
            '</div>' +
          '</div>' +
          '<div class="aiw-dream-preset-submit-wrap">' +
            '<button type="submit" class="aiw-dream-preset-submit-btn" id="aiw-dream-entry-submit-btn">保存</button>' +
          '</div>' +
        '</form>';

      var formEl = entryCreateWrapEl.querySelector('#aiw-dream-module-entry-form');
      var titleInput = entryCreateWrapEl.querySelector('#aiw-dream-entry-title-input');
      var titleCount = entryCreateWrapEl.querySelector('#aiw-dream-entry-title-count');
      var titleError = entryCreateWrapEl.querySelector('#aiw-dream-entry-title-error');
      var contentInput = entryCreateWrapEl.querySelector('#aiw-dream-entry-content-input');
      var contentCount = entryCreateWrapEl.querySelector('#aiw-dream-entry-content-count');
      var contentError = entryCreateWrapEl.querySelector('#aiw-dream-entry-content-error');
      var contentHelpBtn = entryCreateWrapEl.querySelector('#aiw-dream-entry-content-help-btn');
      var varInsertBtn = entryCreateWrapEl.querySelector('#aiw-dream-entry-create-var-btn');
      var varHelpBtn = entryCreateWrapEl.querySelector('#aiw-dream-entry-create-var-help-btn');
      var injHelpBtn = entryCreateWrapEl.querySelector('#aiw-dream-entry-create-injection-help');
      var prioHelpBtn = entryCreateWrapEl.querySelector('#aiw-dream-entry-create-priority-help');
      var posBtns = entryCreateWrapEl.querySelectorAll('[data-create-entry-pos]');
      var prioBtns = entryCreateWrapEl.querySelectorAll('[data-create-entry-priority]');
      var formError = entryCreateWrapEl.querySelector('#aiw-dream-entry-form-error');
      var submitBtn = entryCreateWrapEl.querySelector('#aiw-dream-entry-submit-btn');

      dirtyChecker = function() {
        var t = titleInput ? String(titleInput.value || '') : '';
        var c = contentInput ? String(contentInput.value || '') : '';
        return !!(t.trim() || c.trim() || selectedInjectionPos !== 'preset' || selectedPriority !== 'normal');
      };

      posBtns.forEach(function(btn) {
        btn.addEventListener('click', function() {
          var nextPos = String(btn.getAttribute('data-create-entry-pos') || '').trim();
          if (!nextPos) return;
          selectedInjectionPos = nextPos;
          posBtns.forEach(function(b) {
            var matched = b.getAttribute('data-create-entry-pos') === nextPos;
            b.classList.toggle('is-selected', matched);
            b.setAttribute('aria-checked', matched ? 'true' : 'false');
          });
        });
      });

      prioBtns.forEach(function(btn) {
        btn.addEventListener('click', function() {
          var nextPrio = String(btn.getAttribute('data-create-entry-priority') || '').trim();
          if (!nextPrio) return;
          selectedPriority = nextPrio;
          prioBtns.forEach(function(b) {
            var matched = b.getAttribute('data-create-entry-priority') === nextPrio;
            b.classList.toggle('is-selected', matched);
            b.setAttribute('aria-checked', matched ? 'true' : 'false');
          });
        });
      });

      if (injHelpBtn) {
        injHelpBtn.addEventListener('click', function() {
          openEntryInjectionHelpModal(bridge);
        });
      }
      if (prioHelpBtn) {
        prioHelpBtn.addEventListener('click', function() {
          openEntryPriorityHelpModal(bridge);
        });
      }

      function clearErrors() {
        if (titleError) { titleError.hidden = true; titleError.textContent = ''; }
        if (titleInput) titleInput.classList.remove('is-invalid');
        if (contentError) { contentError.hidden = true; contentError.textContent = ''; }
        if (contentInput) contentInput.classList.remove('is-invalid');
        if (formError) { formError.hidden = true; formError.textContent = ''; }
      }

      if (titleInput) {
        titleInput.addEventListener('input', function() {
          if (titleInput.value.length > 50) titleInput.value = titleInput.value.slice(0, 50);
          if (titleCount) titleCount.textContent = titleInput.value.length + ' / 50';
          if (titleError && !titleError.hidden) {
            titleError.hidden = true;
            titleError.textContent = '';
            titleInput.classList.remove('is-invalid');
          }
        });
      }
      if (contentInput) {
        contentInput.addEventListener('input', function() {
          if (contentInput.value.length > 10000) contentInput.value = contentInput.value.slice(0, 10000);
          if (contentCount) contentCount.textContent = contentInput.value.length + ' / 10000';
          if (contentError && !contentError.hidden) {
            contentError.hidden = true;
            contentError.textContent = '';
            contentInput.classList.remove('is-invalid');
          }
        });
      }
      if (contentHelpBtn) {
        contentHelpBtn.addEventListener('click', function() {
          openPromptContentHelpModal(bridge, false);
        });
      }
      bindVariableToolbar(bridge, contentInput, varInsertBtn, varHelpBtn);

      if (formEl) {
        formEl.addEventListener('submit', async function(ev) {
          ev.preventDefault();
          if (isSubmittingEntry) return;
          clearErrors();

          var rawTitle = titleInput ? String(titleInput.value || '') : '';
          var trimmedTitle = rawTitle.trim();
          var rawContent = contentInput ? String(contentInput.value || '') : '';
          var hasErr = false;

          if (!trimmedTitle) {
            if (titleError) { titleError.textContent = '请输入条目标题'; titleError.hidden = false; }
            if (titleInput) titleInput.classList.add('is-invalid');
            hasErr = true;
          } else if (trimmedTitle.length > 50) {
            if (titleError) { titleError.textContent = '条目标题最多 50 个字符'; titleError.hidden = false; }
            if (titleInput) titleInput.classList.add('is-invalid');
            hasErr = true;
          }

          if (!rawContent.trim()) {
            if (contentError) { contentError.textContent = '请输入提示词内容'; contentError.hidden = false; }
            if (contentInput) contentInput.classList.add('is-invalid');
            hasErr = true;
          } else if (rawContent.length > 10000) {
            if (contentError) { contentError.textContent = '提示词内容最多 10000 个字符'; contentError.hidden = false; }
            if (contentInput) contentInput.classList.add('is-invalid');
            hasErr = true;
          }

          if (hasErr) return;

          if (!store || typeof store.createZhiyuPromptPresetModuleEntry !== 'function') {
            if (formError) { formError.textContent = '本地存储模块尚未就绪，暂时无法保存'; formError.hidden = false; }
            return;
          }

          isSubmittingEntry = true;
          if (submitBtn) {
            submitBtn.disabled = true;
            submitBtn.textContent = '保存中…';
          }
          try {
            var createdRes = await store.createZhiyuPromptPresetModuleEntry(
              targetPreset.id,
              targetMod.id,
              {
                title: trimmedTitle,
                content: rawContent,
                injectionPosition: selectedInjectionPos,
                priority: selectedPriority
              }
            );
            if (!isStillActive()) return;
            if (createdRes && createdRes.preset && typeof bridge.onPresetUpdated === 'function') {
              bridge.onPresetUpdated(createdRes.preset);
            }
            dirtyChecker = null;
            bridge.notifyToast('提示词条目已添加');
            bridge.popView();
          } catch (saveErr) {
            if (!isStillActive()) return;
            var errMsg = String((saveErr && saveErr.message) || '保存失败，请稍后重试');
            if (formError) {
              formError.textContent = errMsg;
              formError.hidden = false;
            }
            bridge.notifyToast(errMsg);
          } finally {
            isSubmittingEntry = false;
            if (submitBtn) {
              submitBtn.disabled = false;
              submitBtn.textContent = '保存';
            }
          }
        });
      }
    }

    function loadDataForEntryCreate() {
      if (!targetEntryPresetId || targetEntryPresetId === builtinId) {
        renderUnavailable('内置的默认知屿预设不支持添加提示词', false);
        return;
      }
      if (!targetEntryModuleId) {
        renderUnavailable('未找到对应的提示词模块', false);
        return;
      }
      if (!store || typeof store.getZhiyuPromptPreset !== 'function') {
        renderUnavailable('本地存储模块尚未就绪', false);
        return;
      }
      if (entryCreateWrapEl) {
        entryCreateWrapEl.innerHTML =
          '<div class="aiw-st-card aiw-st-pad aiw-dream-preset-center-empty">' +
            '<div class="aiw-dream-preset-center-slogan">正在加载模块信息…</div>' +
          '</div>';
      }
      store.getZhiyuPromptPreset(targetEntryPresetId).then(function(foundPreset) {
        if (!isStillActive()) return;
        if (!foundPreset) {
          renderUnavailable('未找到该自定义预设', false);
          return;
        }
        var matched = findModuleInPreset(store, foundPreset, targetEntryModuleId);
        mountEntryCreateForm(foundPreset, matched);
      }).catch(function(err) {
        console.warn('[ZhiyuPreset] load preset for entry create failed:', err);
        if (!isStillActive()) return;
        renderUnavailable('加载模块信息失败，请重试', true);
      });
    }

    loadDataForEntryCreate();
  }

  // ===== 视图 F：提示词条目详情（zhiyu-preset-module-entry-detail） =====
  function renderEntryDetailViewHtml(options) {
    var opts = options && typeof options === 'object' ? options : {};
    return renderSubViewShellHtml({
      title: '提示词详情',
      subtitle: opts.presetName || '自定义预设',
      backBtnId: 'aiw-zhiyu-preset-module-entry-detail-back',
      backLabel: '返回模块详情',
      wrapId: 'aiw-zhiyu-preset-module-entry-detail-wrap',
      loadingText: '正在加载提示词详情…',
      escapeHtml: opts.escapeHtml
    });
  }

  function mountEntryDetailView(layer, bridge) {
    if (!layer || !bridge) return;
    var esc = typeof bridge.escapeHtml === 'function' ? bridge.escapeHtml : defaultEscapeHtml;
    var store = typeof bridge.getStorage === 'function' ? bridge.getStorage() : global.AiWorkspaceStorage;
    var entryDetailWrapEl = layer.querySelector('#aiw-zhiyu-preset-module-entry-detail-wrap');
    var entryDetailSubtitleEl = layer.querySelector('#aiw-zhiyu-preset-topbar-subtitle');
    var backBtn = layer.querySelector('#aiw-zhiyu-preset-module-entry-detail-back');
    var builtinId = (store && store.BUILTIN_ZHIYU_PROMPT_PRESET_ID) || 'builtin_default_zhiyu_preset';
    var targetEntryDetailPresetId = String(bridge.getPresetId ? bridge.getPresetId() : '').trim();
    var targetEntryDetailModuleId = String(bridge.getModuleId ? bridge.getModuleId() : '').trim();
    var targetEntryDetailId = String(bridge.getEntryId ? bridge.getEntryId() : '').trim();
    var reqEpoch = typeof bridge.getEpoch === 'function' ? bridge.getEpoch() : 0;

    var currentEntryDetailPreset = null;
    var currentEntryDetailModule = null;
    var currentEntryDetailRecord = null;
    var isDuplicatingEntry = false;
    var isDeletingEntry = false;

    function isStillActive() {
      if (typeof bridge.isActive === 'function' && !bridge.isActive(reqEpoch, 'zhiyu-preset-module-entry-detail')) {
        return false;
      }
      return !!layer.querySelector('#aiw-zhiyu-preset-module-entry-detail-wrap');
    }

    if (backBtn) {
      backBtn.addEventListener('click', function() {
        if (isDuplicatingEntry || isDeletingEntry) return;
        bridge.popView();
      });
    }

    function isEntryDetailBuiltin(presetRecord) {
      return !presetRecord || presetRecord.type === 'builtin' || presetRecord.isBuiltin === true || presetRecord.id === builtinId;
    }

    function renderEntryDetailHtml(modRecord, entryRecord, presetRecord) {
      if (!entryRecord) {
        return (
          '<div class="aiw-st-card aiw-st-pad aiw-dream-preset-center-empty">' +
            '<span class="aiw-dream-preset-center-icon" aria-hidden="true"><i class="fa-solid fa-circle-exclamation"></i></span>' +
            '<div class="aiw-dream-preset-center-slogan">未找到该提示词条目</div>' +
          '</div>'
        );
      }
      var isBuiltinPreset = isEntryDetailBuiltin(presetRecord);
      var entryEnabled = resolveEntryEnabled(store, entryRecord);
      var parentModEnabled = !!(modRecord && modRecord.enabled === true);
      var entryContent = typeof entryRecord.content === 'string' ? entryRecord.content : '';
      var contentHtml = entryContent.trim()
        ? '<div class="aiw-dream-preset-module-detail-content">' + esc(entryContent) + '</div>'
        : '<p class="aiw-dream-preset-detail-desc is-empty">暂无提示词内容</p>';
      var currentInjVal = resolveEntryInjectionPosition(store, entryRecord);
      var currentInjOpt = getEntryInjectionOption(currentInjVal);
      var injectionCardHtml =
        '<div class="aiw-st-card aiw-dream-module-injection-card">' +
          '<div class="aiw-dream-preset-editor-group-header aiw-dream-module-injection-head">' +
            '<div class="aiw-dream-preset-editor-group-title-wrap">' +
              '<span class="aiw-dream-preset-editor-group-icon" aria-hidden="true"><i class="fa-solid fa-location-dot"></i></span>' +
              '<span class="aiw-dream-preset-editor-group-title">注入位置</span>' +
            '</div>' +
            '<button type="button" class="aiw-dream-preset-help-btn" id="aiw-dream-entry-detail-injection-help" title="查看「注入位置」说明" aria-label="查看注入位置帮助说明">' +
              '<span class="aiw-dream-preset-help-badge" aria-hidden="true">?</span>' +
            '</button>' +
          '</div>' +
          '<button type="button" class="aiw-dream-module-injection-trigger' + (isBuiltinPreset ? ' is-readonly' : '') + '" id="aiw-dream-entry-injection-trigger"' + (isBuiltinPreset ? ' disabled' : '') + ' aria-label="设置注入位置，当前为' + esc(currentInjOpt.label) + '">' +
            '<div class="aiw-dream-module-injection-current">' +
              '<div class="aiw-dream-module-injection-current-row">' +
                '<span class="aiw-dream-preset-style-emoji" aria-hidden="true">' + esc(currentInjOpt.emoji) + '</span>' +
                '<span class="aiw-dream-module-injection-current-label">' + esc(currentInjOpt.label) + '</span>' +
              '</div>' +
              '<div class="aiw-dream-module-injection-current-desc">' + esc(currentInjOpt.desc) + '</div>' +
            '</div>' +
            (!isBuiltinPreset ? '<span class="aiw-dream-preset-item-arrow" aria-hidden="true"><i class="fa-solid fa-chevron-right"></i></span>' : '') +
          '</button>' +
        '</div>';
      var currentPrioVal = resolveEntryPriority(store, entryRecord);
      var currentPrioOpt = getEntryPriorityOption(currentPrioVal);
      var priorityCardHtml =
        '<div class="aiw-st-card aiw-dream-module-injection-card">' +
          '<div class="aiw-dream-preset-editor-group-header aiw-dream-module-injection-head">' +
            '<div class="aiw-dream-preset-editor-group-title-wrap">' +
              '<span class="aiw-dream-preset-editor-group-icon" aria-hidden="true"><i class="fa-solid fa-flag"></i></span>' +
              '<span class="aiw-dream-preset-editor-group-title">规则优先级</span>' +
            '</div>' +
            '<button type="button" class="aiw-dream-preset-help-btn" id="aiw-dream-entry-detail-priority-help" title="查看「规则优先级」说明" aria-label="查看规则优先级帮助说明">' +
              '<span class="aiw-dream-preset-help-badge" aria-hidden="true">?</span>' +
            '</button>' +
          '</div>' +
          '<button type="button" class="aiw-dream-module-injection-trigger' + (isBuiltinPreset ? ' is-readonly' : '') + '" id="aiw-dream-entry-priority-trigger"' + (isBuiltinPreset ? ' disabled' : '') + ' aria-label="设置规则优先级，当前为' + esc(currentPrioOpt.label) + '">' +
            '<div class="aiw-dream-module-injection-current">' +
              '<div class="aiw-dream-module-injection-current-row">' +
                '<span class="aiw-dream-preset-style-emoji" aria-hidden="true">' + esc(currentPrioOpt.emoji) + '</span>' +
                '<span class="aiw-dream-module-injection-current-label">' + esc(currentPrioOpt.label) + '</span>' +
              '</div>' +
              '<div class="aiw-dream-module-injection-current-desc">' + esc(currentPrioOpt.desc) + '</div>' +
            '</div>' +
            (!isBuiltinPreset ? '<span class="aiw-dream-preset-item-arrow" aria-hidden="true"><i class="fa-solid fa-chevron-right"></i></span>' : '') +
          '</button>' +
        '</div>';
      var editEntryActionHtml = !isBuiltinPreset
        ? (
          '<div class="aiw-dream-preset-detail-actions">' +
            '<button type="button" class="aiw-dream-preset-editor-entry-btn" id="aiw-dream-entry-edit-btn">' +
              '<i class="fa-regular fa-pen-to-square" aria-hidden="true"></i>' +
              '<span>编辑条目</span>' +
            '</button>' +
            '<div class="aiw-dream-entry-duplicate-row">' +
              '<button type="button" class="aiw-dream-entry-duplicate-btn" id="aiw-dream-entry-duplicate-btn">' +
                '<i class="fa-regular fa-copy" aria-hidden="true"></i>' +
                '<span>复制条目</span>' +
              '</button>' +
              '<button type="button" class="aiw-dream-preset-help-btn aiw-dream-entry-duplicate-help-btn" id="aiw-dream-entry-duplicate-help-btn" title="查看「什么是复制条目？」" aria-label="查看复制条目帮助说明">' +
                '<span class="aiw-dream-preset-help-badge" aria-hidden="true">?</span>' +
              '</button>' +
            '</div>' +
            '<button type="button" class="aiw-dream-entry-delete-btn" id="aiw-dream-entry-delete-btn">' +
              '<i class="fa-regular fa-trash-can" aria-hidden="true"></i>' +
              '<span>删除条目</span>' +
            '</button>' +
          '</div>'
        )
        : '';
      return (
        '<div class="aiw-st-card aiw-st-pad aiw-dream-preset-detail-card">' +
          '<div class="aiw-dream-preset-detail-header">' +
            '<span class="aiw-dream-preset-editor-group-icon" aria-hidden="true"><i class="fa-solid fa-file-lines"></i></span>' +
            '<div class="aiw-dream-preset-detail-heading">' +
              '<div class="aiw-dream-preset-detail-title-row">' +
                '<span class="aiw-dream-preset-detail-name">' + esc(entryRecord.title || '未命名提示词') + '</span>' +
                '<span class="aiw-dream-preset-module-status-tag ' + (entryEnabled ? 'is-enabled' : 'is-off') + '">' + (entryEnabled ? '已启用' : '已关闭') + '</span>' +
              '</div>' +
              (modRecord && modRecord.name
                ? '<div class="aiw-dream-module-entry-detail-parent">所属模块：' + esc(modRecord.name) + (!parentModEnabled ? '（所属模块已关闭，暂不生效）' : '') + '</div>'
                : '') +
            '</div>' +
          '</div>' +
          '<div class="aiw-dream-preset-detail-desc-box">' +
            '<div class="aiw-dream-preset-detail-section-label">提示词内容</div>' +
            contentHtml +
          '</div>' +
        '</div>' +
        injectionCardHtml +
        priorityCardHtml +
        editEntryActionHtml
      );
    }

    function renderUnavailable(messageText, showRetry) {
      if (!entryDetailWrapEl) return;
      entryDetailWrapEl.innerHTML =
        '<div class="aiw-st-card aiw-st-pad aiw-dream-preset-center-empty" role="alert">' +
          '<span class="aiw-dream-preset-center-icon" aria-hidden="true"><i class="fa-solid fa-circle-exclamation"></i></span>' +
          '<div class="aiw-dream-preset-center-slogan">' + esc(messageText || '未找到该提示词条目') + '</div>' +
          (showRetry
            ? '<button type="button" class="aiw-st-btn-secondary" id="aiw-zhiyu-entry-detail-retry-btn">重新加载</button>'
            : '') +
        '</div>';
      if (showRetry) {
        var retryBtn = entryDetailWrapEl.querySelector('#aiw-zhiyu-entry-detail-retry-btn');
        if (retryBtn) {
          retryBtn.addEventListener('click', function() {
            loadEntryDetailData();
          });
        }
      }
    }

    if (!entryDetailWrapEl) return;

    entryDetailWrapEl.addEventListener('click', function(ev) {
      var injHelpBtn = ev.target && ev.target.closest ? ev.target.closest('#aiw-dream-entry-detail-injection-help') : null;
      if (injHelpBtn) {
        if (typeof ev.stopPropagation === 'function') ev.stopPropagation();
        openEntryInjectionHelpModal(bridge);
        return;
      }
      var prioHelpBtn = ev.target && ev.target.closest ? ev.target.closest('#aiw-dream-entry-detail-priority-help') : null;
      if (prioHelpBtn) {
        if (typeof ev.stopPropagation === 'function') ev.stopPropagation();
        openEntryPriorityHelpModal(bridge);
        return;
      }
      var injTrigger = ev.target && ev.target.closest ? ev.target.closest('#aiw-dream-entry-injection-trigger') : null;
      if (injTrigger) {
        if (isEntryDetailBuiltin(currentEntryDetailPreset)) {
          bridge.notifyToast('内置默认预设不支持修改注入位置');
          return;
        }
        if (!currentEntryDetailModule || !currentEntryDetailModule.id || !currentEntryDetailRecord || !currentEntryDetailRecord.id) {
          bridge.notifyToast('未找到可设置的提示词条目');
          return;
        }
        if (typeof bridge.openEntryInjection === 'function') {
          bridge.openEntryInjection(currentEntryDetailPreset, currentEntryDetailModule, currentEntryDetailRecord);
        }
        return;
      }
      var prioTrigger = ev.target && ev.target.closest ? ev.target.closest('#aiw-dream-entry-priority-trigger') : null;
      if (prioTrigger) {
        if (isEntryDetailBuiltin(currentEntryDetailPreset)) {
          bridge.notifyToast('内置默认预设不支持修改规则优先级');
          return;
        }
        if (!currentEntryDetailModule || !currentEntryDetailModule.id || !currentEntryDetailRecord || !currentEntryDetailRecord.id) {
          bridge.notifyToast('未找到可设置的提示词条目');
          return;
        }
        if (typeof bridge.openEntryPriority === 'function') {
          bridge.openEntryPriority(currentEntryDetailPreset, currentEntryDetailModule, currentEntryDetailRecord);
        }
        return;
      }
      var dupHelpBtn = ev.target && ev.target.closest ? ev.target.closest('#aiw-dream-entry-duplicate-help-btn') : null;
      if (dupHelpBtn) {
        if (typeof ev.stopPropagation === 'function') ev.stopPropagation();
        openEntryDuplicateHelpModal(bridge);
        return;
      }
      var dupEntryBtn = ev.target && ev.target.closest ? ev.target.closest('#aiw-dream-entry-duplicate-btn') : null;
      if (dupEntryBtn) {
        if (isDuplicatingEntry || isDeletingEntry) return;
        if (isEntryDetailBuiltin(currentEntryDetailPreset)) {
          bridge.notifyToast('内置默认预设不支持复制提示词条目');
          return;
        }
        if (!currentEntryDetailModule || !currentEntryDetailModule.id || !currentEntryDetailRecord || !currentEntryDetailRecord.id) {
          bridge.notifyToast('未找到可复制的提示词条目');
          return;
        }
        if (!store || typeof store.duplicateZhiyuPromptPresetModuleEntry !== 'function') {
          bridge.notifyToast('本地存储模块尚未就绪，暂时无法复制');
          return;
        }
        isDuplicatingEntry = true;
        dupEntryBtn.disabled = true;
        var dupLabelSpan = dupEntryBtn.querySelector('span');
        if (dupLabelSpan) dupLabelSpan.textContent = '复制中…';
        store.duplicateZhiyuPromptPresetModuleEntry(
          currentEntryDetailPreset.id,
          currentEntryDetailModule.id,
          currentEntryDetailRecord.id
        ).then(function(dupRes) {
          if (!isStillActive()) return;
          if (dupRes && dupRes.preset && typeof bridge.onPresetUpdated === 'function') {
            bridge.onPresetUpdated(dupRes.preset);
          }
          var createdDupEntry = (dupRes && dupRes.entry) ? dupRes.entry : null;
          if (typeof bridge.setHighlightEntryId === 'function') {
            bridge.setHighlightEntryId(createdDupEntry ? createdDupEntry.id : '');
          }
          bridge.notifyToast('提示词条目已复制');
          bridge.popView();
        }).catch(function(dupErr) {
          console.warn('[ZhiyuPreset] duplicate entry failed:', dupErr);
          if (!isStillActive()) return;
          bridge.notifyToast(String((dupErr && dupErr.message) || '复制失败，请稍后重试'));
        }).finally(function() {
          isDuplicatingEntry = false;
          var liveDupBtn = entryDetailWrapEl ? entryDetailWrapEl.querySelector('#aiw-dream-entry-duplicate-btn') : null;
          if (liveDupBtn) {
            liveDupBtn.disabled = false;
            var liveSpan = liveDupBtn.querySelector('span');
            if (liveSpan) liveSpan.textContent = '复制条目';
          }
        });
        return;
      }
      var deleteEntryBtn = ev.target && ev.target.closest ? ev.target.closest('#aiw-dream-entry-delete-btn') : null;
      if (deleteEntryBtn) {
        if (isDeletingEntry || isDuplicatingEntry) return;
        if (isEntryDetailBuiltin(currentEntryDetailPreset)) {
          bridge.notifyToast('内置默认预设不支持删除提示词条目');
          return;
        }
        if (!currentEntryDetailModule || !currentEntryDetailModule.id || !currentEntryDetailRecord || !currentEntryDetailRecord.id) {
          bridge.notifyToast('未找到可删除的提示词条目');
          return;
        }
        var entryNameForConfirm = String(currentEntryDetailRecord.title || '未命名提示词');
        var confirmBodyHtml =
          '<p class="aiw-st-modal-msg aiw-dream-entry-del-msg">' +
            '确定要删除『' + esc(entryNameForConfirm) + '』吗？删除后，这条提示词将从当前模块中移除。' +
          '</p>';
        var confirmFooterHtml =
          '<button type="button" class="aiw-st-btn-secondary aiw-st-btn-sm" id="aiw-dream-entry-del-cancel">取消</button>' +
          '<button type="button" class="aiw-st-btn-danger aiw-st-btn-sm" id="aiw-dream-entry-del-confirm">确认删除</button>';
        var modal = bridge.showCustomModal('删除提示词条目？', confirmBodyHtml, confirmFooterHtml);
        if (!modal) return;
        var cancelBtn = modal.querySelector('#aiw-dream-entry-del-cancel');
        var confirmBtn = modal.querySelector('#aiw-dream-entry-del-confirm');
        if (cancelBtn) {
          cancelBtn.addEventListener('click', function() {
            if (isDeletingEntry) return;
            bridge.closeModalOverlay();
          });
        }
        if (confirmBtn) {
          confirmBtn.addEventListener('click', function() {
            if (isDeletingEntry) return;
            if (!store || typeof store.deleteZhiyuPromptPresetModuleEntry !== 'function') {
              bridge.notifyToast('本地存储模块尚未就绪，暂时无法删除');
              return;
            }
            isDeletingEntry = true;
            confirmBtn.disabled = true;
            confirmBtn.textContent = '删除中…';
            if (cancelBtn) cancelBtn.disabled = true;
            var delPresetId = currentEntryDetailPreset.id;
            var delModuleId = currentEntryDetailModule.id;
            var delEntryId = currentEntryDetailRecord.id;
            store.deleteZhiyuPromptPresetModuleEntry(delPresetId, delModuleId, delEntryId).then(function(delRes) {
              if (!isStillActive()) return;
              var updatedPreset = (delRes && delRes.preset) ? delRes.preset : currentEntryDetailPreset;
              var updatedMod = (delRes && delRes.module) ? delRes.module : currentEntryDetailModule;
              if (updatedPreset && typeof bridge.onPresetUpdated === 'function') {
                bridge.onPresetUpdated(updatedPreset);
              }
              bridge.closeModalOverlay();
              if (typeof bridge.setDeletedUndoPayload === 'function') {
                bridge.setDeletedUndoPayload((delRes && delRes.deletedEntry)
                  ? {
                      presetId: updatedPreset.id,
                      moduleId: updatedMod.id,
                      entry: delRes.deletedEntry,
                      index: typeof delRes.deletedIndex === 'number' ? delRes.deletedIndex : 0
                    }
                  : null);
              }
              bridge.popView();
            }).catch(function(delErr) {
              console.warn('[ZhiyuPreset] delete entry failed:', delErr);
              if (!isStillActive()) return;
              bridge.notifyToast(String((delErr && delErr.message) || '删除提示词条目失败，请稍后重试'));
              if (confirmBtn && confirmBtn.parentNode) {
                confirmBtn.disabled = false;
                confirmBtn.textContent = '确认删除';
              }
              if (cancelBtn && cancelBtn.parentNode) {
                cancelBtn.disabled = false;
              }
            }).finally(function() {
              isDeletingEntry = false;
            });
          });
        }
        return;
      }
      var editEntryBtn = ev.target && ev.target.closest ? ev.target.closest('#aiw-dream-entry-edit-btn') : null;
      if (!editEntryBtn) return;
      if (isEntryDetailBuiltin(currentEntryDetailPreset)) {
        bridge.notifyToast('内置默认预设不支持编辑提示词条目');
        return;
      }
      if (!currentEntryDetailModule || !currentEntryDetailModule.id || !currentEntryDetailRecord || !currentEntryDetailRecord.id) {
        bridge.notifyToast('未找到可编辑的提示词条目');
        return;
      }
      if (typeof bridge.openEntryEdit === 'function') {
        bridge.openEntryEdit(currentEntryDetailPreset, currentEntryDetailModule, currentEntryDetailRecord);
      }
    });

    function loadEntryDetailData() {
      if (!targetEntryDetailPresetId || !targetEntryDetailModuleId || !targetEntryDetailId) {
        renderUnavailable('未找到该提示词条目', false);
        return;
      }
      if (!store || typeof store.getZhiyuPromptPreset !== 'function') {
        renderUnavailable('本地存储模块尚未就绪', false);
        return;
      }
      entryDetailWrapEl.innerHTML =
        '<div class="aiw-st-card aiw-st-pad aiw-dream-preset-center-empty">' +
          '<div class="aiw-dream-preset-center-slogan">正在加载提示词详情…</div>' +
        '</div>';
      loadMigratedZhiyuPreset(store, targetEntryDetailPresetId, builtinId).then(function(foundPreset) {
        if (!isStillActive()) return;
        if (!foundPreset) {
          renderUnavailable('未找到该自定义预设', false);
          return;
        }
        currentEntryDetailPreset = foundPreset;
        if (entryDetailSubtitleEl) {
          entryDetailSubtitleEl.textContent = String(foundPreset.name || '自定义预设');
        }
        var matchedMod = findModuleInPreset(store, foundPreset, targetEntryDetailModuleId);
        currentEntryDetailModule = matchedMod;
        var matchedEntry = findEntryInModule(store, matchedMod, targetEntryDetailId);
        currentEntryDetailRecord = matchedEntry;
        entryDetailWrapEl.innerHTML = renderEntryDetailHtml(currentEntryDetailModule, currentEntryDetailRecord, foundPreset);
      }).catch(function(err) {
        console.warn('[ZhiyuPreset] load entry detail failed:', err);
        if (!isStillActive()) return;
        renderUnavailable('加载提示词详情失败，请重试', true);
      });
    }

    loadEntryDetailData();
  }

  // ===== 视图 G：编辑提示词条目（zhiyu-preset-module-entry-edit） =====
  function renderEntryEditViewHtml(options) {
    var opts = options && typeof options === 'object' ? options : {};
    return renderSubViewShellHtml({
      title: '编辑提示词条目',
      subtitle: opts.presetName || '自定义预设',
      backBtnId: 'aiw-zhiyu-preset-module-entry-edit-back',
      backLabel: '返回提示词详情',
      wrapId: 'aiw-zhiyu-preset-module-entry-edit-wrap',
      loadingText: '正在加载提示词信息…',
      escapeHtml: opts.escapeHtml
    });
  }

  function mountEntryEditView(layer, bridge) {
    if (!layer || !bridge) return;
    var esc = typeof bridge.escapeHtml === 'function' ? bridge.escapeHtml : defaultEscapeHtml;
    var store = typeof bridge.getStorage === 'function' ? bridge.getStorage() : global.AiWorkspaceStorage;
    var entryEditWrapEl = layer.querySelector('#aiw-zhiyu-preset-module-entry-edit-wrap');
    var entryEditSubtitleEl = layer.querySelector('#aiw-zhiyu-preset-topbar-subtitle');
    var backBtn = layer.querySelector('#aiw-zhiyu-preset-module-entry-edit-back');
    var builtinId = (store && store.BUILTIN_ZHIYU_PROMPT_PRESET_ID) || 'builtin_default_zhiyu_preset';
    var targetEditEntryPresetId = String(bridge.getPresetId ? bridge.getPresetId() : '').trim();
    var targetEditEntryModuleId = String(bridge.getModuleId ? bridge.getModuleId() : '').trim();
    var targetEditEntryId = String(bridge.getEntryId ? bridge.getEntryId() : '').trim();
    var reqEpoch = typeof bridge.getEpoch === 'function' ? bridge.getEpoch() : 0;

    var dirtyChecker = null;
    var isSubmittingEntryEdit = false;

    function isStillActive() {
      if (typeof bridge.isActive === 'function' && !bridge.isActive(reqEpoch, 'zhiyu-preset-module-entry-edit')) {
        return false;
      }
      return !!layer.querySelector('#aiw-zhiyu-preset-module-entry-edit-wrap');
    }

    if (backBtn) {
      backBtn.addEventListener('click', function() {
        if (isSubmittingEntryEdit) return;
        if (typeof dirtyChecker === 'function' && dirtyChecker()) {
          bridge.showConfirmModal(
            '放弃未保存的修改？',
            '当前提示词条目有未保存的修改，离开后修改内容将不会保留。',
            '放弃修改',
            true,
            function() {
              bridge.popView();
            }
          );
          return;
        }
        bridge.popView();
      });
    }

    function renderUnavailable(messageText, showRetry) {
      if (!entryEditWrapEl) return;
      dirtyChecker = null;
      entryEditWrapEl.innerHTML =
        '<div class="aiw-st-card aiw-st-pad aiw-dream-preset-center-empty" role="alert">' +
          '<span class="aiw-dream-preset-center-icon" aria-hidden="true"><i class="fa-solid fa-circle-exclamation"></i></span>' +
          '<div class="aiw-dream-preset-center-slogan">' + esc(messageText || '当前提示词条目暂不支持编辑') + '</div>' +
          (showRetry
            ? '<button type="button" class="aiw-st-btn-secondary" id="aiw-zhiyu-entry-edit-retry-btn">重新加载</button>'
            : '') +
        '</div>';
      if (showRetry) {
        var retryBtn = entryEditWrapEl.querySelector('#aiw-zhiyu-entry-edit-retry-btn');
        if (retryBtn) {
          retryBtn.addEventListener('click', function() {
            loadDataForEntryEdit();
          });
        }
      }
    }

    function mountEntryEditForm(presetRecord, modRecord, entryRecord) {
      if (!entryEditWrapEl || !isStillActive()) return;
      if (!presetRecord || presetRecord.type === 'builtin' || presetRecord.isBuiltin === true || presetRecord.id === builtinId) {
        renderUnavailable('内置的默认知屿预设不支持编辑提示词条目', false);
        return;
      }
      if (!modRecord || !modRecord.id) {
        renderUnavailable('未找到对应的提示词模块', false);
        return;
      }
      if (!entryRecord || !entryRecord.id) {
        renderUnavailable('未找到对应的提示词条目', false);
        return;
      }
      var targetPreset = presetRecord;
      var targetMod = modRecord;
      var targetEntry = entryRecord;
      var initialTitle = String(targetEntry.title || '');
      var initialContent = typeof targetEntry.content === 'string' ? targetEntry.content : '';

      if (entryEditSubtitleEl) {
        entryEditSubtitleEl.textContent = String(targetPreset.name || '自定义预设') + ' · ' + String(targetMod.name || '提示词模块');
      }

      entryEditWrapEl.innerHTML =
        '<form class="aiw-dream-preset-create-form aiw-dream-preset-module-create-form" id="aiw-dream-module-entry-edit-form" novalidate>' +
          '<div class="aiw-st-card aiw-st-pad aiw-dream-preset-form-card">' +
            '<div class="aiw-dream-module-entry-parent-badge">' +
              '<i class="fa-solid fa-puzzle-piece" aria-hidden="true"></i>' +
              '<span>所属模块：' + esc(targetMod.name || '未命名模块') + '</span>' +
            '</div>' +
            '<div class="aiw-dream-preset-field">' +
              '<div class="aiw-dream-preset-label-row">' +
                '<label class="aiw-dream-preset-label" for="aiw-dream-entry-edit-title-input">' +
                  '条目标题 <span class="aiw-dream-preset-required" aria-hidden="true">*</span>' +
                '</label>' +
                '<span class="aiw-dream-preset-counter" id="aiw-dream-entry-edit-title-count">' + initialTitle.length + ' / 50</span>' +
              '</div>' +
              '<input type="text" class="aiw-field-input aiw-dream-preset-input" id="aiw-dream-entry-edit-title-input" maxlength="50" autocomplete="off" placeholder="例如：角色性格一致性" value="' + esc(initialTitle) + '" />' +
              '<div class="aiw-dream-preset-error" id="aiw-dream-entry-edit-title-error" role="alert" hidden></div>' +
            '</div>' +
            '<div class="aiw-dream-preset-field">' +
              '<div class="aiw-dream-preset-label-row">' +
                '<label class="aiw-dream-preset-label" for="aiw-dream-entry-edit-content-input">' +
                  '提示词内容 <span class="aiw-dream-preset-required" aria-hidden="true">*</span>' +
                '</label>' +
                '<button type="button" class="aiw-dream-preset-help-btn" id="aiw-dream-entry-edit-content-help-btn" title="查看「如何编写提示词？」" aria-label="查看如何编写提示词帮助说明">' +
                  '<span class="aiw-dream-preset-help-badge" aria-hidden="true">?</span>' +
                '</button>' +
              '</div>' +
              '<div class="aiw-dream-var-toolbar" role="toolbar" aria-label="织梦变量快捷插入">' +
                '<button type="button" class="aiw-dream-var-insert-trigger" id="aiw-dream-entry-edit-var-btn">' +
                  '<i class="fa-solid fa-code" aria-hidden="true"></i>' +
                  '<span>插入变量</span>' +
                '</button>' +
                '<button type="button" class="aiw-dream-preset-help-btn aiw-dream-var-help-btn" id="aiw-dream-entry-edit-var-help-btn" title="查看「什么是织梦变量？」" aria-label="查看什么是织梦变量帮助说明">' +
                  '<span class="aiw-dream-preset-help-badge" aria-hidden="true">?</span>' +
                '</button>' +
              '</div>' +
              '<textarea class="aiw-field-input aiw-dream-preset-textarea aiw-dream-module-content-textarea" id="aiw-dream-entry-edit-content-input" maxlength="10000" rows="8" placeholder="在这里写下希望 AI 遵循的创作规则……">' + esc(initialContent) + '</textarea>' +
              '<div class="aiw-dream-module-content-foot">' +
                '<div class="aiw-dream-preset-error" id="aiw-dream-entry-edit-content-error" role="alert" hidden></div>' +
                '<span class="aiw-dream-preset-counter aiw-dream-module-content-counter" id="aiw-dream-entry-edit-content-count">' + initialContent.length + ' / 10000</span>' +
              '</div>' +
            '</div>' +
            '<div class="aiw-dream-preset-form-error" id="aiw-dream-entry-edit-form-error" role="alert" hidden></div>' +
          '</div>' +
          '<div class="aiw-dream-preset-submit-wrap">' +
            '<button type="submit" class="aiw-dream-preset-submit-btn" id="aiw-dream-entry-edit-submit-btn">保存修改</button>' +
          '</div>' +
        '</form>';

      var formEl = entryEditWrapEl.querySelector('#aiw-dream-module-entry-edit-form');
      var titleInput = entryEditWrapEl.querySelector('#aiw-dream-entry-edit-title-input');
      var titleCount = entryEditWrapEl.querySelector('#aiw-dream-entry-edit-title-count');
      var titleError = entryEditWrapEl.querySelector('#aiw-dream-entry-edit-title-error');
      var contentInput = entryEditWrapEl.querySelector('#aiw-dream-entry-edit-content-input');
      var contentCount = entryEditWrapEl.querySelector('#aiw-dream-entry-edit-content-count');
      var contentError = entryEditWrapEl.querySelector('#aiw-dream-entry-edit-content-error');
      var contentHelpBtn = entryEditWrapEl.querySelector('#aiw-dream-entry-edit-content-help-btn');
      var varInsertBtn = entryEditWrapEl.querySelector('#aiw-dream-entry-edit-var-btn');
      var varHelpBtn = entryEditWrapEl.querySelector('#aiw-dream-entry-edit-var-help-btn');
      var formError = entryEditWrapEl.querySelector('#aiw-dream-entry-edit-form-error');
      var submitBtn = entryEditWrapEl.querySelector('#aiw-dream-entry-edit-submit-btn');

      dirtyChecker = function() {
        var curTitle = titleInput ? String(titleInput.value || '') : initialTitle;
        var curContent = contentInput ? String(contentInput.value || '') : initialContent;
        return curTitle !== initialTitle || curContent !== initialContent;
      };

      function clearErrors() {
        if (titleError) { titleError.hidden = true; titleError.textContent = ''; }
        if (titleInput) titleInput.classList.remove('is-invalid');
        if (contentError) { contentError.hidden = true; contentError.textContent = ''; }
        if (contentInput) contentInput.classList.remove('is-invalid');
        if (formError) { formError.hidden = true; formError.textContent = ''; }
      }

      if (titleInput) {
        titleInput.addEventListener('input', function() {
          if (titleInput.value.length > 50) titleInput.value = titleInput.value.slice(0, 50);
          if (titleCount) titleCount.textContent = titleInput.value.length + ' / 50';
          if (titleError && !titleError.hidden) {
            titleError.hidden = true;
            titleError.textContent = '';
            titleInput.classList.remove('is-invalid');
          }
        });
      }
      if (contentInput) {
        contentInput.addEventListener('input', function() {
          if (contentInput.value.length > 10000) contentInput.value = contentInput.value.slice(0, 10000);
          if (contentCount) contentCount.textContent = contentInput.value.length + ' / 10000';
          if (contentError && !contentError.hidden) {
            contentError.hidden = true;
            contentError.textContent = '';
            contentInput.classList.remove('is-invalid');
          }
        });
      }
      if (contentHelpBtn) {
        contentHelpBtn.addEventListener('click', function() {
          openPromptContentHelpModal(bridge, true);
        });
      }
      bindVariableToolbar(bridge, contentInput, varInsertBtn, varHelpBtn);

      if (formEl) {
        formEl.addEventListener('submit', async function(ev) {
          ev.preventDefault();
          if (isSubmittingEntryEdit) return;
          clearErrors();

          var rawTitle = titleInput ? String(titleInput.value || '') : '';
          var trimmedTitle = rawTitle.trim();
          var rawContent = contentInput ? String(contentInput.value || '') : '';
          var hasErr = false;

          if (!trimmedTitle) {
            if (titleError) { titleError.textContent = '请输入条目标题'; titleError.hidden = false; }
            if (titleInput) titleInput.classList.add('is-invalid');
            hasErr = true;
          } else if (trimmedTitle.length > 50) {
            if (titleError) { titleError.textContent = '条目标题最多 50 个字符'; titleError.hidden = false; }
            if (titleInput) titleInput.classList.add('is-invalid');
            hasErr = true;
          }

          if (!rawContent.trim()) {
            if (contentError) { contentError.textContent = '请输入提示词内容'; contentError.hidden = false; }
            if (contentInput) contentInput.classList.add('is-invalid');
            hasErr = true;
          } else if (rawContent.length > 10000) {
            if (contentError) { contentError.textContent = '提示词内容最多 10000 个字符'; contentError.hidden = false; }
            if (contentInput) contentInput.classList.add('is-invalid');
            hasErr = true;
          }

          if (hasErr) return;

          if (!store || typeof store.updateZhiyuPromptPresetModuleEntry !== 'function') {
            if (formError) { formError.textContent = '本地存储模块尚未就绪，暂时无法保存修改'; formError.hidden = false; }
            return;
          }

          isSubmittingEntryEdit = true;
          if (submitBtn) {
            submitBtn.disabled = true;
            submitBtn.textContent = '保存中…';
          }
          try {
            var updatedRes = await store.updateZhiyuPromptPresetModuleEntry(
              targetPreset.id,
              targetMod.id,
              targetEntry.id,
              { title: trimmedTitle, content: rawContent }
            );
            if (!isStillActive()) return;
            if (updatedRes && updatedRes.preset && typeof bridge.onPresetUpdated === 'function') {
              bridge.onPresetUpdated(updatedRes.preset);
            }
            initialTitle = (updatedRes && updatedRes.entry && typeof updatedRes.entry.title === 'string') ? updatedRes.entry.title : trimmedTitle;
            initialContent = (updatedRes && updatedRes.entry && typeof updatedRes.entry.content === 'string') ? updatedRes.entry.content : rawContent;
            dirtyChecker = null;
            bridge.notifyToast('提示词条目已更新');
            bridge.popView();
          } catch (saveErr) {
            if (!isStillActive()) return;
            var errMsg = String((saveErr && saveErr.message) || '保存失败，请稍后重试');
            if (formError) {
              formError.textContent = errMsg;
              formError.hidden = false;
            }
            bridge.notifyToast(errMsg);
          } finally {
            isSubmittingEntryEdit = false;
            if (submitBtn) {
              submitBtn.disabled = false;
              submitBtn.textContent = '保存修改';
            }
          }
        });
      }
    }

    function loadDataForEntryEdit() {
      if (!targetEditEntryPresetId || targetEditEntryPresetId === builtinId) {
        renderUnavailable('内置的默认知屿预设不支持编辑提示词条目', false);
        return;
      }
      if (!targetEditEntryModuleId) {
        renderUnavailable('未找到对应的提示词模块', false);
        return;
      }
      if (!targetEditEntryId) {
        renderUnavailable('未找到对应的提示词条目', false);
        return;
      }
      if (!store || typeof store.getZhiyuPromptPreset !== 'function') {
        renderUnavailable('本地存储模块尚未就绪', false);
        return;
      }
      if (entryEditWrapEl) {
        entryEditWrapEl.innerHTML =
          '<div class="aiw-st-card aiw-st-pad aiw-dream-preset-center-empty">' +
            '<div class="aiw-dream-preset-center-slogan">正在加载提示词信息…</div>' +
          '</div>';
      }
      loadMigratedZhiyuPreset(store, targetEditEntryPresetId, builtinId).then(function(foundPreset) {
        if (!isStillActive()) return;
        if (!foundPreset) {
          renderUnavailable('未找到该自定义预设', false);
          return;
        }
        var matchedMod = findModuleInPreset(store, foundPreset, targetEditEntryModuleId);
        var matchedEntry = findEntryInModule(store, matchedMod, targetEditEntryId);
        mountEntryEditForm(foundPreset, matchedMod, matchedEntry);
      }).catch(function(err) {
        console.warn('[ZhiyuPreset] load preset for entry edit failed:', err);
        if (!isStillActive()) return;
        renderUnavailable('加载提示词信息失败，请重试', true);
      });
    }

    loadDataForEntryEdit();
  }

  // ===== 视图 H：设置注入位置（zhiyu-preset-module-entry-injection） =====
  function renderEntryInjectionViewHtml(options) {
    var opts = options && typeof options === 'object' ? options : {};
    return renderSubViewShellHtml({
      title: '注入位置',
      subtitle: opts.presetName || '自定义预设',
      backBtnId: 'aiw-zhiyu-preset-module-entry-injection-back',
      backLabel: '返回提示词详情',
      wrapId: 'aiw-zhiyu-preset-module-entry-injection-wrap',
      loadingText: '正在加载注入位置设置…',
      escapeHtml: opts.escapeHtml
    });
  }

  function mountEntryInjectionView(layer, bridge) {
    if (!layer || !bridge) return;
    var esc = typeof bridge.escapeHtml === 'function' ? bridge.escapeHtml : defaultEscapeHtml;
    var store = typeof bridge.getStorage === 'function' ? bridge.getStorage() : global.AiWorkspaceStorage;
    var entryInjWrapEl = layer.querySelector('#aiw-zhiyu-preset-module-entry-injection-wrap');
    var entryInjSubtitleEl = layer.querySelector('#aiw-zhiyu-preset-topbar-subtitle');
    var backBtn = layer.querySelector('#aiw-zhiyu-preset-module-entry-injection-back');
    var builtinId = (store && store.BUILTIN_ZHIYU_PROMPT_PRESET_ID) || 'builtin_default_zhiyu_preset';
    var targetInjPresetId = String(bridge.getPresetId ? bridge.getPresetId() : '').trim();
    var targetInjModuleId = String(bridge.getModuleId ? bridge.getModuleId() : '').trim();
    var targetInjEntryId = String(bridge.getEntryId ? bridge.getEntryId() : '').trim();
    var reqEpoch = typeof bridge.getEpoch === 'function' ? bridge.getEpoch() : 0;

    var dirtyChecker = null;
    var isSavingPosition = false;

    function isStillActive() {
      if (typeof bridge.isActive === 'function' && !bridge.isActive(reqEpoch, 'zhiyu-preset-module-entry-injection')) {
        return false;
      }
      return !!layer.querySelector('#aiw-zhiyu-preset-module-entry-injection-wrap');
    }

    if (backBtn) {
      backBtn.addEventListener('click', function() {
        if (isSavingPosition) return;
        if (typeof dirtyChecker === 'function' && dirtyChecker()) {
          bridge.showConfirmModal(
            '放弃未保存的修改？',
            '当前注入位置设置尚未保存，离开后选择将不会保留。',
            '放弃修改',
            true,
            function() {
              bridge.popView();
            }
          );
          return;
        }
        bridge.popView();
      });
    }

    function renderUnavailable(messageText, showRetry) {
      if (!entryInjWrapEl) return;
      dirtyChecker = null;
      entryInjWrapEl.innerHTML =
        '<div class="aiw-st-card aiw-st-pad aiw-dream-preset-center-empty" role="alert">' +
          '<span class="aiw-dream-preset-center-icon" aria-hidden="true"><i class="fa-solid fa-circle-exclamation"></i></span>' +
          '<div class="aiw-dream-preset-center-slogan">' + esc(messageText || '该提示词条目暂不支持设置注入位置') + '</div>' +
          (showRetry
            ? '<button type="button" class="aiw-st-btn-secondary" id="aiw-zhiyu-entry-inj-retry-btn">重新加载</button>'
            : '') +
        '</div>';
      if (showRetry) {
        var retryBtn = entryInjWrapEl.querySelector('#aiw-zhiyu-entry-inj-retry-btn');
        if (retryBtn) {
          retryBtn.addEventListener('click', function() {
            loadDataForEntryInjection();
          });
        }
      }
    }

    function mountEntryInjectionPicker(presetRecord, modRecord, entryRecord) {
      if (!entryInjWrapEl || !isStillActive()) return;
      if (!presetRecord || presetRecord.type === 'builtin' || presetRecord.isBuiltin === true || presetRecord.id === builtinId) {
        renderUnavailable('内置的默认知屿预设不支持修改注入位置', false);
        return;
      }
      if (!modRecord || !modRecord.id) {
        renderUnavailable('未找到对应的提示词模块', false);
        return;
      }
      if (!entryRecord || !entryRecord.id) {
        renderUnavailable('未找到对应的提示词条目', false);
        return;
      }
      var targetPreset = presetRecord;
      var targetMod = modRecord;
      var targetEntry = entryRecord;
      var savedPosition = resolveEntryInjectionPosition(store, targetEntry);
      var selectedPosition = savedPosition;

      dirtyChecker = function() {
        return selectedPosition !== savedPosition;
      };
      if (entryInjSubtitleEl) {
        entryInjSubtitleEl.textContent = String(targetPreset.name || '自定义预设');
      }

      var cardsHtml = ENTRY_INJECTION_OPTIONS.map(function(opt) {
        var isSelected = opt.value === selectedPosition;
        return (
          '<button type="button" class="aiw-dream-preset-style-card' + (isSelected ? ' is-selected' : '') + '" data-entry-injection-pos="' + esc(opt.value) + '" role="radio" aria-checked="' + (isSelected ? 'true' : 'false') + '">' +
            '<div class="aiw-dream-preset-style-card-top">' +
              '<div class="aiw-dream-preset-style-card-title-wrap">' +
                '<span class="aiw-dream-preset-style-emoji" aria-hidden="true">' + esc(opt.emoji) + '</span>' +
                '<span class="aiw-dream-preset-style-title">' + esc(opt.label) + '</span>' +
              '</div>' +
              '<span class="aiw-dream-preset-style-radio" aria-hidden="true"></span>' +
            '</div>' +
            '<p class="aiw-dream-preset-style-desc">' + esc(opt.desc) + '</p>' +
            '<p class="aiw-dream-preset-style-suitable">' + esc(opt.suitable) + '</p>' +
          '</button>'
        );
      }).join('');

      entryInjWrapEl.innerHTML =
        '<div class="aiw-st-card aiw-dream-preset-editor-group-card">' +
          '<div class="aiw-dream-preset-editor-group-header">' +
            '<div class="aiw-dream-preset-editor-group-title-wrap">' +
              '<span class="aiw-dream-preset-editor-group-icon" aria-hidden="true"><i class="fa-solid fa-location-dot"></i></span>' +
              '<span class="aiw-dream-preset-editor-group-title">注入位置</span>' +
            '</div>' +
            '<button type="button" class="aiw-dream-preset-help-btn" id="aiw-dream-entry-injection-help-btn" title="查看「注入位置」说明" aria-label="查看注入位置帮助说明">' +
              '<span class="aiw-dream-preset-help-badge" aria-hidden="true">?</span>' +
            '</button>' +
          '</div>' +
          '<div class="aiw-dream-module-injection-sub-name">当前条目：' + esc(targetEntry.title || '未命名提示词') + '（' + esc(targetMod.name || '提示词模块') + '）</div>' +
          '<div class="aiw-dream-preset-style-list" role="radiogroup" aria-label="提示词条目注入位置">' +
            cardsHtml +
          '</div>' +
        '</div>' +
        '<div class="aiw-dream-preset-editor-save-wrap">' +
          '<button type="button" class="aiw-dream-preset-submit-btn" id="aiw-dream-entry-injection-save-btn">保存设置</button>' +
        '</div>';

      var optionBtns = entryInjWrapEl.querySelectorAll('[data-entry-injection-pos]');
      var helpBtn = entryInjWrapEl.querySelector('#aiw-dream-entry-injection-help-btn');
      var saveBtn = entryInjWrapEl.querySelector('#aiw-dream-entry-injection-save-btn');

      function setSelectedPosition(nextPos) {
        selectedPosition = nextPos;
        optionBtns.forEach(function(btn) {
          var matched = btn.getAttribute('data-entry-injection-pos') === nextPos;
          btn.classList.toggle('is-selected', matched);
          btn.setAttribute('aria-checked', matched ? 'true' : 'false');
        });
      }

      optionBtns.forEach(function(btn) {
        btn.addEventListener('click', function() {
          var nextPos = String(btn.getAttribute('data-entry-injection-pos') || '').trim();
          if (!nextPos) return;
          setSelectedPosition(nextPos);
        });
      });

      if (helpBtn) {
        helpBtn.addEventListener('click', function() {
          openEntryInjectionHelpModal(bridge);
        });
      }

      if (saveBtn) {
        saveBtn.addEventListener('click', async function() {
          if (isSavingPosition) return;
          if (!store || typeof store.updateZhiyuPromptPresetModuleEntryInjectionPosition !== 'function') {
            bridge.notifyToast('本地存储模块尚未就绪，暂时无法保存注入位置');
            return;
          }
          isSavingPosition = true;
          saveBtn.disabled = true;
          saveBtn.textContent = '保存中…';
          try {
            var updatedRes = await store.updateZhiyuPromptPresetModuleEntryInjectionPosition(
              targetPreset.id,
              targetMod.id,
              targetEntry.id,
              selectedPosition
            );
            if (!isStillActive()) return;
            if (updatedRes && updatedRes.preset && typeof bridge.onPresetUpdated === 'function') {
              bridge.onPresetUpdated(updatedRes.preset);
            }
            savedPosition = selectedPosition;
            dirtyChecker = null;
            bridge.notifyToast('注入位置已保存');
            bridge.popView();
          } catch (saveErr) {
            if (!isStillActive()) return;
            bridge.notifyToast(String((saveErr && saveErr.message) || '保存失败，请稍后重试'));
          } finally {
            isSavingPosition = false;
            if (saveBtn) {
              saveBtn.disabled = false;
              saveBtn.textContent = '保存设置';
            }
          }
        });
      }
    }

    function loadDataForEntryInjection() {
      if (!targetInjPresetId || targetInjPresetId === builtinId) {
        renderUnavailable('内置的默认知屿预设不支持修改注入位置', false);
        return;
      }
      if (!targetInjModuleId) {
        renderUnavailable('未找到对应的提示词模块', false);
        return;
      }
      if (!targetInjEntryId) {
        renderUnavailable('未找到对应的提示词条目', false);
        return;
      }
      if (!store || typeof store.getZhiyuPromptPreset !== 'function') {
        renderUnavailable('本地存储模块尚未就绪', false);
        return;
      }
      if (entryInjWrapEl) {
        entryInjWrapEl.innerHTML =
          '<div class="aiw-st-card aiw-st-pad aiw-dream-preset-center-empty">' +
            '<div class="aiw-dream-preset-center-slogan">正在加载注入位置设置…</div>' +
          '</div>';
      }
      loadMigratedZhiyuPreset(store, targetInjPresetId, builtinId).then(function(foundPreset) {
        if (!isStillActive()) return;
        if (!foundPreset) {
          renderUnavailable('未找到该自定义预设', false);
          return;
        }
        var matchedMod = findModuleInPreset(store, foundPreset, targetInjModuleId);
        var matchedEntry = findEntryInModule(store, matchedMod, targetInjEntryId);
        mountEntryInjectionPicker(foundPreset, matchedMod, matchedEntry);
      }).catch(function(err) {
        console.warn('[ZhiyuPreset] load preset for entry injection failed:', err);
        if (!isStillActive()) return;
        renderUnavailable('加载提示词信息失败，请重试', true);
      });
    }

    loadDataForEntryInjection();
  }

  // ===== 视图 I：设置规则优先级（zhiyu-preset-module-entry-priority） =====
  function renderEntryPriorityViewHtml(options) {
    var opts = options && typeof options === 'object' ? options : {};
    return renderSubViewShellHtml({
      title: '规则优先级',
      subtitle: opts.presetName || '自定义预设',
      backBtnId: 'aiw-zhiyu-preset-module-entry-priority-back',
      backLabel: '返回提示词详情',
      wrapId: 'aiw-zhiyu-preset-module-entry-priority-wrap',
      loadingText: '正在加载规则优先级设置…',
      escapeHtml: opts.escapeHtml
    });
  }

  function mountEntryPriorityView(layer, bridge) {
    if (!layer || !bridge) return;
    var esc = typeof bridge.escapeHtml === 'function' ? bridge.escapeHtml : defaultEscapeHtml;
    var store = typeof bridge.getStorage === 'function' ? bridge.getStorage() : global.AiWorkspaceStorage;
    var entryPrioWrapEl = layer.querySelector('#aiw-zhiyu-preset-module-entry-priority-wrap');
    var entryPrioSubtitleEl = layer.querySelector('#aiw-zhiyu-preset-topbar-subtitle');
    var backBtn = layer.querySelector('#aiw-zhiyu-preset-module-entry-priority-back');
    var builtinId = (store && store.BUILTIN_ZHIYU_PROMPT_PRESET_ID) || 'builtin_default_zhiyu_preset';
    var targetPrioPresetId = String(bridge.getPresetId ? bridge.getPresetId() : '').trim();
    var targetPrioModuleId = String(bridge.getModuleId ? bridge.getModuleId() : '').trim();
    var targetPrioEntryId = String(bridge.getEntryId ? bridge.getEntryId() : '').trim();
    var reqEpoch = typeof bridge.getEpoch === 'function' ? bridge.getEpoch() : 0;

    var dirtyChecker = null;
    var isSavingPriority = false;

    function isStillActive() {
      if (typeof bridge.isActive === 'function' && !bridge.isActive(reqEpoch, 'zhiyu-preset-module-entry-priority')) {
        return false;
      }
      return !!layer.querySelector('#aiw-zhiyu-preset-module-entry-priority-wrap');
    }

    if (backBtn) {
      backBtn.addEventListener('click', function() {
        if (isSavingPriority) return;
        if (typeof dirtyChecker === 'function' && dirtyChecker()) {
          bridge.showConfirmModal(
            '放弃未保存的修改？',
            '当前规则优先级设置尚未保存，离开后选择将不会保留。',
            '放弃修改',
            true,
            function() {
              bridge.popView();
            }
          );
          return;
        }
        bridge.popView();
      });
    }

    function renderUnavailable(messageText, showRetry) {
      if (!entryPrioWrapEl) return;
      dirtyChecker = null;
      entryPrioWrapEl.innerHTML =
        '<div class="aiw-st-card aiw-st-pad aiw-dream-preset-center-empty" role="alert">' +
          '<span class="aiw-dream-preset-center-icon" aria-hidden="true"><i class="fa-solid fa-circle-exclamation"></i></span>' +
          '<div class="aiw-dream-preset-center-slogan">' + esc(messageText || '该提示词条目暂不支持设置规则优先级') + '</div>' +
          (showRetry
            ? '<button type="button" class="aiw-st-btn-secondary" id="aiw-zhiyu-entry-prio-retry-btn">重新加载</button>'
            : '') +
        '</div>';
      if (showRetry) {
        var retryBtn = entryPrioWrapEl.querySelector('#aiw-zhiyu-entry-prio-retry-btn');
        if (retryBtn) {
          retryBtn.addEventListener('click', function() {
            loadDataForEntryPriority();
          });
        }
      }
    }

    function mountEntryPriorityPicker(presetRecord, modRecord, entryRecord) {
      if (!entryPrioWrapEl || !isStillActive()) return;
      if (!presetRecord || presetRecord.type === 'builtin' || presetRecord.isBuiltin === true || presetRecord.id === builtinId) {
        renderUnavailable('内置的默认知屿预设不支持修改规则优先级', false);
        return;
      }
      if (!modRecord || !modRecord.id) {
        renderUnavailable('未找到对应的提示词模块', false);
        return;
      }
      if (!entryRecord || !entryRecord.id) {
        renderUnavailable('未找到对应的提示词条目', false);
        return;
      }
      var targetPreset = presetRecord;
      var targetMod = modRecord;
      var targetEntry = entryRecord;
      var savedPriority = resolveEntryPriority(store, targetEntry);
      var selectedPriority = savedPriority;

      dirtyChecker = function() {
        return selectedPriority !== savedPriority;
      };
      if (entryPrioSubtitleEl) {
        entryPrioSubtitleEl.textContent = String(targetPreset.name || '自定义预设');
      }

      var cardsHtml = ENTRY_PRIORITY_OPTIONS.map(function(opt) {
        var isSelected = opt.value === selectedPriority;
        return (
          '<button type="button" class="aiw-dream-preset-style-card' + (isSelected ? ' is-selected' : '') + '" data-entry-priority-val="' + esc(opt.value) + '" role="radio" aria-checked="' + (isSelected ? 'true' : 'false') + '">' +
            '<div class="aiw-dream-preset-style-card-top">' +
              '<div class="aiw-dream-preset-style-card-title-wrap">' +
                '<span class="aiw-dream-preset-style-emoji" aria-hidden="true">' + esc(opt.emoji) + '</span>' +
                '<span class="aiw-dream-preset-style-title">' + esc(opt.label) + '</span>' +
              '</div>' +
              '<span class="aiw-dream-preset-style-radio" aria-hidden="true"></span>' +
            '</div>' +
            '<p class="aiw-dream-preset-style-desc">' + esc(opt.desc) + '</p>' +
          '</button>'
        );
      }).join('');

      entryPrioWrapEl.innerHTML =
        '<div class="aiw-st-card aiw-dream-preset-editor-group-card">' +
          '<div class="aiw-dream-preset-editor-group-header">' +
            '<div class="aiw-dream-preset-editor-group-title-wrap">' +
              '<span class="aiw-dream-preset-editor-group-icon" aria-hidden="true"><i class="fa-solid fa-flag"></i></span>' +
              '<span class="aiw-dream-preset-editor-group-title">规则优先级</span>' +
            '</div>' +
            '<button type="button" class="aiw-dream-preset-help-btn" id="aiw-dream-entry-priority-help-btn" title="查看「规则优先级」说明" aria-label="查看规则优先级帮助说明">' +
              '<span class="aiw-dream-preset-help-badge" aria-hidden="true">?</span>' +
            '</button>' +
          '</div>' +
          '<div class="aiw-dream-module-injection-sub-name">当前条目：' + esc(targetEntry.title || '未命名提示词') + '（' + esc(targetMod.name || '提示词模块') + '）</div>' +
          '<div class="aiw-dream-preset-style-list" role="radiogroup" aria-label="提示词条目规则优先级">' +
            cardsHtml +
          '</div>' +
        '</div>' +
        '<div class="aiw-dream-preset-editor-save-wrap">' +
          '<button type="button" class="aiw-dream-preset-submit-btn" id="aiw-dream-entry-priority-save-btn">保存设置</button>' +
        '</div>';

      var optionBtns = entryPrioWrapEl.querySelectorAll('[data-entry-priority-val]');
      var helpBtn = entryPrioWrapEl.querySelector('#aiw-dream-entry-priority-help-btn');
      var saveBtn = entryPrioWrapEl.querySelector('#aiw-dream-entry-priority-save-btn');

      function setSelectedPriority(nextPrio) {
        selectedPriority = nextPrio;
        optionBtns.forEach(function(btn) {
          var matched = btn.getAttribute('data-entry-priority-val') === nextPrio;
          btn.classList.toggle('is-selected', matched);
          btn.setAttribute('aria-checked', matched ? 'true' : 'false');
        });
      }

      optionBtns.forEach(function(btn) {
        btn.addEventListener('click', function() {
          var nextPrio = String(btn.getAttribute('data-entry-priority-val') || '').trim();
          if (!nextPrio) return;
          setSelectedPriority(nextPrio);
        });
      });

      if (helpBtn) {
        helpBtn.addEventListener('click', function() {
          openEntryPriorityHelpModal(bridge);
        });
      }

      if (saveBtn) {
        saveBtn.addEventListener('click', async function() {
          if (isSavingPriority) return;
          if (!store || typeof store.updateZhiyuPromptPresetModuleEntryPriority !== 'function') {
            bridge.notifyToast('本地存储模块尚未就绪，暂时无法保存规则优先级');
            return;
          }
          isSavingPriority = true;
          saveBtn.disabled = true;
          saveBtn.textContent = '保存中…';
          try {
            var updatedRes = await store.updateZhiyuPromptPresetModuleEntryPriority(
              targetPreset.id,
              targetMod.id,
              targetEntry.id,
              selectedPriority
            );
            if (!isStillActive()) return;
            if (updatedRes && updatedRes.preset && typeof bridge.onPresetUpdated === 'function') {
              bridge.onPresetUpdated(updatedRes.preset);
            }
            savedPriority = selectedPriority;
            dirtyChecker = null;
            bridge.notifyToast('规则优先级已保存');
            bridge.popView();
          } catch (saveErr) {
            if (!isStillActive()) return;
            bridge.notifyToast(String((saveErr && saveErr.message) || '保存失败，请稍后重试'));
          } finally {
            isSavingPriority = false;
            if (saveBtn) {
              saveBtn.disabled = false;
              saveBtn.textContent = '保存设置';
            }
          }
        });
      }
    }

    function loadDataForEntryPriority() {
      if (!targetPrioPresetId || targetPrioPresetId === builtinId) {
        renderUnavailable('内置的默认知屿预设不支持修改规则优先级', false);
        return;
      }
      if (!targetPrioModuleId) {
        renderUnavailable('未找到对应的提示词模块', false);
        return;
      }
      if (!targetPrioEntryId) {
        renderUnavailable('未找到对应的提示词条目', false);
        return;
      }
      if (!store || typeof store.getZhiyuPromptPreset !== 'function') {
        renderUnavailable('本地存储模块尚未就绪', false);
        return;
      }
      if (entryPrioWrapEl) {
        entryPrioWrapEl.innerHTML =
          '<div class="aiw-st-card aiw-st-pad aiw-dream-preset-center-empty">' +
            '<div class="aiw-dream-preset-center-slogan">正在加载规则优先级设置…</div>' +
          '</div>';
      }
      loadMigratedZhiyuPreset(store, targetPrioPresetId, builtinId).then(function(foundPreset) {
        if (!isStillActive()) return;
        if (!foundPreset) {
          renderUnavailable('未找到该自定义预设', false);
          return;
        }
        var matchedMod = findModuleInPreset(store, foundPreset, targetPrioModuleId);
        var matchedEntry = findEntryInModule(store, matchedMod, targetPrioEntryId);
        mountEntryPriorityPicker(foundPreset, matchedMod, matchedEntry);
      }).catch(function(err) {
        console.warn('[ZhiyuPreset] load preset for entry priority failed:', err);
        if (!isStillActive()) return;
        renderUnavailable('加载提示词信息失败，请重试', true);
      });
    }

    loadDataForEntryPriority();
  }

  // ===== 阶段 4 移植：最终提示词预览与知屿变量上下文替换（严格只读） =====
  function getZhiyuPromptVariableLabel(token) {
    for (var i = 0; i < ZHIYU_PROMPT_VARIABLES.length; i++) {
      if (ZHIYU_PROMPT_VARIABLES[i].token === token) {
        return ZHIYU_PROMPT_VARIABLES[i].label;
      }
    }
    return '';
  }

  function resolveZhiyuPromptVariables(text, variableContext) {
    var rawText = String(text == null ? '' : text);
    var ctx = variableContext && typeof variableContext === 'object' ? variableContext : {};
    var values = {
      char: ctx.char != null ? String(ctx.char).trim() : '',
      user: ctx.user != null ? String(ctx.user).trim() : '',
      story: ctx.story != null ? String(ctx.story).trim() : ''
    };
    var resolvedTokens = [];
    var resolvedSeen = {};
    var unresolvedTokens = [];
    var unresolvedSeen = {};

    var replacedText = rawText.replace(/\{\{(char|user|story)\}\}/g, function(match, key) {
      var val = values[key];
      if (val) {
        if (!resolvedSeen[match]) {
          resolvedSeen[match] = true;
          resolvedTokens.push(match);
        }
        return val;
      }
      if (!unresolvedSeen[match]) {
        unresolvedSeen[match] = true;
        unresolvedTokens.push(match);
      }
      return match;
    });

    return {
      text: replacedText,
      originalText: rawText,
      resolvedVariables: resolvedTokens,
      unresolvedVariables: unresolvedTokens,
      hasUnresolved: unresolvedTokens.length > 0
    };
  }

  function assembleZhiyuPresetFinalPreview(store, presetRecord, options) {
    var previewOpts = options && typeof options === 'object' ? options : {};
    var hasVarContext = !!(previewOpts.variableContext && typeof previewOpts.variableContext === 'object');
    var varContext = hasVarContext ? previewOpts.variableContext : null;

    var sections = ENTRY_INJECTION_OPTIONS.map(function(opt) {
      return {
        key: opt.value,
        emoji: opt.emoji,
        title: opt.shortLabel,
        items: []
      };
    });
    var sectionMap = {};
    for (var si = 0; si < sections.length; si++) {
      sectionMap[sections[si].key] = sections[si];
    }

    var modulesList = [];
    if (presetRecord && typeof presetRecord === 'object') {
      if (store && typeof store.getZhiyuPromptPresetModules === 'function') {
        modulesList = store.getZhiyuPromptPresetModules(presetRecord);
      } else if (presetRecord.advancedConfig && Array.isArray(presetRecord.advancedConfig.modules)) {
        modulesList = presetRecord.advancedConfig.modules.slice();
      }
    }

    var totalCount = 0;
    var allUnresolved = [];
    var allUnresolvedSeen = {};

    for (var mi = 0; mi < modulesList.length; mi++) {
      var mod = modulesList[mi];
      if (!mod || typeof mod !== 'object' || mod.enabled !== true) {
        continue;
      }
      var moduleName = String(mod.name == null ? '' : mod.name).trim() || '未命名模块';
      var entries = resolveModuleEntries(store, mod);
      for (var ei = 0; ei < entries.length; ei++) {
        var entry = entries[ei];
        if (!entry || typeof entry !== 'object') continue;
        if (!resolveEntryEnabled(store, entry)) continue;
        var rawContent = typeof entry.content === 'string' ? entry.content : '';
        if (!rawContent.trim()) continue;

        var posKey = resolveEntryInjectionPosition(store, entry);
        var posOpt = getEntryInjectionOption(posKey);
        var prioKey = resolveEntryPriority(store, entry);
        var prioOpt = getEntryPriorityOption(prioKey);
        var targetSection = sectionMap[posOpt.value] || sections[0];
        var resolvedRes = hasVarContext
          ? resolveZhiyuPromptVariables(rawContent, varContext)
          : {
              text: rawContent,
              originalText: rawContent,
              resolvedVariables: [],
              unresolvedVariables: [],
              hasUnresolved: false
            };

        for (var ui = 0; ui < resolvedRes.unresolvedVariables.length; ui++) {
          var uTok = resolvedRes.unresolvedVariables[ui];
          if (!allUnresolvedSeen[uTok]) {
            allUnresolvedSeen[uTok] = true;
            allUnresolved.push(uTok);
          }
        }

        targetSection.items.push({
          moduleId: String(mod.id || ''),
          moduleName: moduleName,
          entryId: String(entry.id || ''),
          entryTitle: String(entry.title == null ? '' : entry.title).trim() || '未命名提示词',
          content: rawContent,
          resolvedContent: resolvedRes.text,
          unresolvedVariables: resolvedRes.unresolvedVariables,
          hasUnresolved: resolvedRes.hasUnresolved,
          injectionPosition: posOpt.value,
          injectionLabel: posOpt.shortLabel,
          injectionEmoji: posOpt.emoji,
          priority: prioOpt.value,
          priorityLabel: prioOpt.shortLabel,
          priorityEmoji: prioOpt.emoji
        });
        totalCount += 1;
      }
    }

    return {
      presetId: String((presetRecord && presetRecord.id) || ''),
      presetName: String((presetRecord && presetRecord.name) || '自定义预设'),
      totalCount: totalCount,
      unresolvedVariables: allUnresolved,
      hasUnresolved: allUnresolved.length > 0,
      sections: sections
    };
  }

  function formatZhiyuPresetPreviewPlainText(previewData, previewMode) {
    if (!previewData || !Array.isArray(previewData.sections)) return '';
    var useResolved = previewMode === 'resolved';
    var sectionBlocks = [];
    for (var i = 0; i < previewData.sections.length; i++) {
      var sec = previewData.sections[i];
      if (!sec || !Array.isArray(sec.items) || sec.items.length === 0) continue;
      var entryBlocks = [];
      for (var j = 0; j < sec.items.length; j++) {
        var item = sec.items[j];
        var bodyText = useResolved && typeof item.resolvedContent === 'string'
          ? item.resolvedContent
          : item.content;
        entryBlocks.push(
          '[' + item.moduleName + '] ' + item.entryTitle + '\n' + bodyText
        );
      }
      sectionBlocks.push(
        '【' + sec.title + '】\n\n' + entryBlocks.join('\n\n')
      );
    }
    return sectionBlocks.join('\n\n\n');
  }

  function openVariablePreviewHelpModal(bridge) {
    if (!bridge || typeof bridge.showCustomModal !== 'function') return;
    var helpBodyHtml =
      '<div class="aiw-dream-preset-help-body">' +
        '<div class="aiw-dream-preset-help-block">' +
          '<div class="aiw-dream-preset-help-label">说明</div>' +
          '<p class="aiw-dream-preset-help-text">知屿会根据当前对话与个人资料信息，将提示词中的变量转换为对应的名称，方便你检查实际使用效果。</p>' +
        '</div>' +
        '<div class="aiw-dream-preset-help-block">' +
          '<div class="aiw-dream-preset-help-label">示例</div>' +
          '<div class="aiw-dream-preset-help-example-list">' +
            '<div class="aiw-dream-preset-help-example-item">' +
              '<div class="aiw-dream-preset-help-example-tag">原始提示词：</div>' +
              '<p class="aiw-dream-preset-help-text">「请保持 {{char}} 的性格一致，不要替 {{user}} 决定行动。」</p>' +
            '</div>' +
            '<div class="aiw-dream-preset-help-example-item">' +
              '<div class="aiw-dream-preset-help-example-tag">替换预览：</div>' +
              '<p class="aiw-dream-preset-help-text">「请保持阿屿的性格一致，不要替林知夏决定行动。」</p>' +
            '</div>' +
          '</div>' +
        '</div>' +
        '<div class="aiw-dream-preset-help-block">' +
          '<div class="aiw-dream-preset-help-label">推荐建议</div>' +
          '<p class="aiw-dream-preset-help-text">如果预览中出现未解析的变量，请检查当前对话是否已绑定角色、是否已打开对话，以及个人资料名称是否已设置。</p>' +
        '</div>' +
      '</div>';
    var helpFooterHtml =
      '<button type="button" class="aiw-st-btn-primary aiw-st-btn-sm aiw-dream-preset-help-close-btn" id="aiw-dream-var-preview-help-close">关闭</button>';
    var modal = bridge.showCustomModal('什么是变量替换预览？', helpBodyHtml, helpFooterHtml);
    if (!modal) return;
    var closeBtn = modal.querySelector('#aiw-dream-var-preview-help-close');
    if (closeBtn) {
      closeBtn.addEventListener('click', function() {
        bridge.closeModalOverlay();
      });
    }
  }

  function openFinalPreviewHelpModal(bridge) {
    if (!bridge || typeof bridge.showCustomModal !== 'function') return;
    var helpBodyHtml =
      '<div class="aiw-dream-preset-help-body">' +
        '<div class="aiw-dream-preset-help-block">' +
          '<div class="aiw-dream-preset-help-label">说明</div>' +
          '<p class="aiw-dream-preset-help-text">这里展示当前预设中已经启用的创作规则，以及它们在不同注入区域中的排列方式。</p>' +
        '</div>' +
        '<div class="aiw-dream-preset-help-block">' +
          '<div class="aiw-dream-preset-help-label">推荐建议</div>' +
          '<p class="aiw-dream-preset-help-text">如果发现某条规则没有显示，请检查所属模块和条目是否都已开启。</p>' +
        '</div>' +
        '<div class="aiw-dream-preset-help-block">' +
          '<div class="aiw-dream-preset-help-label">特别提醒</div>' +
          '<p class="aiw-dream-preset-help-text">预览仅展示用户可编辑的预设内容，不包含平台内部固定规则，也不代表 AI 最终一定会遵循所有提示词。</p>' +
        '</div>' +
      '</div>';
    var helpFooterHtml =
      '<button type="button" class="aiw-st-btn-primary aiw-st-btn-sm aiw-dream-preset-help-close-btn" id="aiw-dream-preview-help-close">关闭</button>';
    var modal = bridge.showCustomModal('什么是最终提示词预览？', helpBodyHtml, helpFooterHtml);
    if (!modal) return;
    var closeBtn = modal.querySelector('#aiw-dream-preview-help-close');
    if (closeBtn) {
      closeBtn.addEventListener('click', function() {
        bridge.closeModalOverlay();
      });
    }
  }

  async function copyPreviewTextSafely(bridge, text) {
    if (bridge && typeof bridge.copyText === 'function') {
      return await bridge.copyText(text);
    }
    var content = String(text == null ? '' : text);
    if (!content) {
      if (bridge && typeof bridge.notifyToast === 'function') {
        bridge.notifyToast('当前暂无有效提示词可复制');
      }
      return false;
    }
    try {
      if (global.navigator && global.navigator.clipboard && global.navigator.clipboard.writeText) {
        await global.navigator.clipboard.writeText(content);
        if (bridge && typeof bridge.notifyToast === 'function') {
          bridge.notifyToast('已复制到剪贴板');
        }
        return true;
      }
    } catch (_) {}
    if (bridge && typeof bridge.notifyToast === 'function') {
      bridge.notifyToast('复制失败，请手动长按选择文本复制');
    }
    return false;
  }

  // ===== 视图 J：最终提示词预览（zhiyu-preset-final-preview） =====
  function renderFinalPreviewViewHtml(options) {
    var opts = options && typeof options === 'object' ? options : {};
    return renderSubViewShellHtml({
      title: '提示词预览',
      subtitle: opts.presetName || '自定义预设',
      backBtnId: 'aiw-zhiyu-preset-final-preview-back',
      backLabel: '返回提示词模块',
      wrapId: 'aiw-dream-preset-final-preview-wrap',
      loadingText: '正在加载提示词预览…',
      escapeHtml: opts.escapeHtml
    });
  }

  function mountFinalPreviewView(layer, bridge) {
    if (!layer || !bridge) return;
    var esc = typeof bridge.escapeHtml === 'function' ? bridge.escapeHtml : defaultEscapeHtml;
    var store = typeof bridge.getStorage === 'function' ? bridge.getStorage() : global.AiWorkspaceStorage;
    var previewWrapEl = layer.querySelector('#aiw-dream-preset-final-preview-wrap');
    var previewSubtitleEl = layer.querySelector('#aiw-zhiyu-preset-topbar-subtitle');
    var backBtn = layer.querySelector('#aiw-zhiyu-preset-final-preview-back');
    var previewBuiltinId = (store && store.BUILTIN_ZHIYU_PROMPT_PRESET_ID) || 'builtin_default_zhiyu_preset';
    var targetPreviewPresetId = String(bridge.getPresetId ? bridge.getPresetId() : '').trim();
    var reqEpoch = typeof bridge.getEpoch === 'function' ? bridge.getEpoch() : 0;

    function isStillActive() {
      if (typeof bridge.isActive === 'function' && !bridge.isActive(reqEpoch, 'zhiyu-preset-final-preview')) {
        return false;
      }
      return !!layer.querySelector('#aiw-dream-preset-final-preview-wrap');
    }

    if (backBtn) {
      backBtn.addEventListener('click', function() {
        bridge.popView();
      });
    }

    function renderFinalPreviewUnavailable(messageText, allowRetry) {
      if (!previewWrapEl) return;
      previewWrapEl.innerHTML =
        '<div class="aiw-st-card aiw-st-pad aiw-dream-preset-center-empty" role="alert">' +
          '<span class="aiw-dream-preset-center-icon" aria-hidden="true"><i class="fa-solid fa-circle-exclamation"></i></span>' +
          '<div class="aiw-dream-preset-center-slogan">' + esc(messageText || '暂时无法加载提示词预览') + '</div>' +
          (allowRetry
            ? '<button type="button" class="aiw-st-btn-secondary aiw-st-btn-sm" id="aiw-zhiyu-final-preview-retry-btn" style="margin-top:10px;">重新加载</button>'
            : '') +
        '</div>';
      var retryBtn = previewWrapEl.querySelector('#aiw-zhiyu-final-preview-retry-btn');
      if (retryBtn) {
        retryBtn.addEventListener('click', function() {
          loadPresetForFinalPreview();
        });
      }
    }

    function mountFinalPreviewUI(presetRecord, zhiyuVarContext) {
      if (!previewWrapEl) return;
      if (!presetRecord || presetRecord.type === 'builtin' || presetRecord.isBuiltin === true || presetRecord.id === previewBuiltinId) {
        renderFinalPreviewUnavailable('内置的默认知屿预设不支持高级模式提示词预览', false);
        return;
      }
      if (previewSubtitleEl) {
        previewSubtitleEl.textContent = String(presetRecord.name || '自定义预设');
      }

      var previewData = assembleZhiyuPresetFinalPreview(store, presetRecord, {
        variableContext: zhiyuVarContext && typeof zhiyuVarContext === 'object'
          ? zhiyuVarContext
          : { char: '', user: '', story: '' }
      });
      var currentPreviewMode = 'resolved';

      function formatUnresolvedTokenSummary(tokens) {
        return tokens.map(function(tok) {
          var lbl = getZhiyuPromptVariableLabel(tok);
          return lbl ? (tok + '（' + lbl + '）') : tok;
        }).join('、');
      }

      function buildPreviewSectionsHtml(mode) {
        var isResolvedMode = mode === 'resolved';
        return previewData.sections.map(function(sec) {
          var countText = sec.items.length + ' 条';
          var bodyHtml = '';
          if (sec.items.length === 0) {
            bodyHtml =
              '<div class="aiw-dream-preview-section-empty">暂无有效提示词</div>';
          } else {
            bodyHtml =
              '<div class="aiw-dream-preview-entry-list">' +
                sec.items.map(function(item) {
                  var displayContent = isResolvedMode ? item.resolvedContent : item.content;
                  var unresolvedHintHtml = (isResolvedMode && item.hasUnresolved && item.unresolvedVariables.length > 0)
                    ? (
                      '<div class="aiw-dream-preview-entry-unresolved" role="status">' +
                        '<i class="fa-solid fa-circle-info" aria-hidden="true"></i>' +
                        '<span>以下变量尚未解析，已保留原占位符：' + esc(formatUnresolvedTokenSummary(item.unresolvedVariables)) + '</span>' +
                      '</div>'
                    )
                    : '';
                  return (
                    '<article class="aiw-dream-preview-entry-card">' +
                      '<div class="aiw-dream-preview-entry-head">' +
                        '<span class="aiw-dream-preview-module-tag">' + esc(item.moduleName) + '</span>' +
                        '<h3 class="aiw-dream-preview-entry-title">' + esc(item.entryTitle) + '</h3>' +
                      '</div>' +
                      '<div class="aiw-dream-preview-entry-meta">' +
                        '<span class="aiw-dream-preview-meta-chip">' +
                          '<span aria-hidden="true">' + esc(item.injectionEmoji) + '</span>' +
                          '<span>注入位置：' + esc(item.injectionLabel) + '</span>' +
                        '</span>' +
                        '<span class="aiw-dream-preview-meta-chip">' +
                          '<span aria-hidden="true">' + esc(item.priorityEmoji) + '</span>' +
                          '<span>规则优先级：' + esc(item.priorityLabel) + '</span>' +
                        '</span>' +
                      '</div>' +
                      unresolvedHintHtml +
                      '<div class="aiw-dream-preview-entry-content">' + esc(displayContent) + '</div>' +
                    '</article>'
                  );
                }).join('') +
              '</div>';
          }
          return (
            '<section class="aiw-st-card aiw-dream-preview-section-card" data-preview-zone="' + esc(sec.key) + '">' +
              '<div class="aiw-dream-preview-section-header">' +
                '<div class="aiw-dream-preview-section-title-wrap">' +
                  '<span class="aiw-dream-preview-section-emoji" aria-hidden="true">' + esc(sec.emoji) + '</span>' +
                  '<span class="aiw-dream-preview-section-title">' + esc(sec.title) + '</span>' +
                '</div>' +
                '<span class="aiw-dream-preview-section-count">' + esc(countText) + '</span>' +
              '</div>' +
              bodyHtml +
            '</section>'
          );
        }).join('');
      }

      function buildUnresolvedBannerHtml(mode) {
        if (mode !== 'resolved' || !previewData.hasUnresolved || previewData.unresolvedVariables.length === 0) {
          return '';
        }
        return (
          '<div class="aiw-dream-preview-unresolved-banner" role="status">' +
            '<i class="fa-solid fa-triangle-exclamation" aria-hidden="true"></i>' +
            '<span>当前对话上下文缺少部分变量对应的数据，以下变量尚未解析并保留原占位符：' + esc(formatUnresolvedTokenSummary(previewData.unresolvedVariables)) + '</span>' +
          '</div>'
        );
      }

      var initialUnresolvedBannerHtml = buildUnresolvedBannerHtml(currentPreviewMode);
      previewWrapEl.innerHTML =
        '<div class="aiw-dream-preview-page">' +
          '<div class="aiw-st-card aiw-dream-preset-module-header-card aiw-dream-preview-intro-card">' +
            '<div class="aiw-dream-preset-editor-group-header">' +
              '<div class="aiw-dream-preset-editor-group-title-wrap">' +
                '<span class="aiw-dream-preset-editor-group-icon" aria-hidden="true"><i class="fa-regular fa-file-lines"></i></span>' +
                '<span class="aiw-dream-preset-editor-group-title">提示词预览</span>' +
              '</div>' +
              '<button type="button" class="aiw-dream-preset-help-btn" id="aiw-dream-preview-help-btn" title="查看「什么是最终提示词预览？」" aria-label="查看什么是最终提示词预览帮助说明">' +
                '<span class="aiw-dream-preset-help-badge" aria-hidden="true">?</span>' +
              '</button>' +
            '</div>' +
            '<p class="aiw-dream-preset-module-intro">查看当前预设中参与故事生成的创作规则。</p>' +
            '<div class="aiw-dream-preview-mode-row">' +
              '<div class="aiw-dream-preview-mode-switch" role="tablist" aria-label="提示词预览模式切换">' +
                '<button type="button" class="aiw-dream-preview-mode-tab" data-preview-mode="raw" role="tab" aria-selected="false">原始提示词</button>' +
                '<button type="button" class="aiw-dream-preview-mode-tab is-active" data-preview-mode="resolved" role="tab" aria-selected="true">变量替换预览</button>' +
              '</div>' +
              '<button type="button" class="aiw-dream-preset-help-btn aiw-dream-preview-var-help-btn" id="aiw-dream-preview-var-help-btn" title="查看「什么是变量替换预览？」" aria-label="查看什么是变量替换预览帮助说明">' +
                '<span class="aiw-dream-preset-help-badge" aria-hidden="true">?</span>' +
              '</button>' +
            '</div>' +
          '</div>' +
          '<div id="aiw-dream-preview-unresolved-wrap"' + (initialUnresolvedBannerHtml ? '' : ' hidden') + '>' + initialUnresolvedBannerHtml + '</div>' +
          '<div class="aiw-dream-preview-sections" id="aiw-dream-preview-sections">' +
            buildPreviewSectionsHtml(currentPreviewMode) +
          '</div>' +
          '<div class="aiw-dream-preview-footer">' +
            '<button type="button" class="aiw-dream-preset-submit-btn aiw-dream-preview-copy-btn" id="aiw-dream-preview-copy-btn">' +
              '<i class="fa-regular fa-copy" aria-hidden="true"></i>' +
              '<span>复制预览内容</span>' +
            '</button>' +
          '</div>' +
        '</div>';

      var helpBtn = previewWrapEl.querySelector('#aiw-dream-preview-help-btn');
      var varHelpBtn = previewWrapEl.querySelector('#aiw-dream-preview-var-help-btn');
      var modeBtns = previewWrapEl.querySelectorAll('[data-preview-mode]');
      var unresolvedWrapEl = previewWrapEl.querySelector('#aiw-dream-preview-unresolved-wrap');
      var sectionsEl = previewWrapEl.querySelector('#aiw-dream-preview-sections');
      var copyBtn = previewWrapEl.querySelector('#aiw-dream-preview-copy-btn');

      function switchPreviewMode(nextMode) {
        var normalizedMode = nextMode === 'raw' ? 'raw' : 'resolved';
        if (normalizedMode === currentPreviewMode) return;
        currentPreviewMode = normalizedMode;
        modeBtns.forEach(function(btn) {
          var matched = btn.getAttribute('data-preview-mode') === normalizedMode;
          btn.classList.toggle('is-active', matched);
          btn.setAttribute('aria-selected', matched ? 'true' : 'false');
        });
        if (unresolvedWrapEl) {
          var nextBannerHtml = buildUnresolvedBannerHtml(currentPreviewMode);
          unresolvedWrapEl.innerHTML = nextBannerHtml;
          unresolvedWrapEl.hidden = !nextBannerHtml;
        }
        if (sectionsEl) {
          sectionsEl.innerHTML = buildPreviewSectionsHtml(currentPreviewMode);
        }
      }

      modeBtns.forEach(function(btn) {
        btn.addEventListener('click', function() {
          switchPreviewMode(btn.getAttribute('data-preview-mode'));
        });
      });

      if (helpBtn) {
        helpBtn.addEventListener('click', function() {
          openFinalPreviewHelpModal(bridge);
        });
      }
      if (varHelpBtn) {
        varHelpBtn.addEventListener('click', function() {
          openVariablePreviewHelpModal(bridge);
        });
      }
      if (copyBtn) {
        copyBtn.addEventListener('click', async function() {
          var plainText = formatZhiyuPresetPreviewPlainText(previewData, currentPreviewMode);
          if (!plainText) {
            if (typeof bridge.notifyToast === 'function') {
              bridge.notifyToast('当前暂无有效提示词可复制');
            }
            return;
          }
          await copyPreviewTextSafely(bridge, plainText);
        });
      }
    }

    function loadPresetForFinalPreview() {
      if (!targetPreviewPresetId || targetPreviewPresetId === previewBuiltinId) {
        renderFinalPreviewUnavailable('内置的默认知屿预设不支持高级模式提示词预览', false);
        return;
      }
      if (!store || typeof store.getZhiyuPromptPreset !== 'function') {
        renderFinalPreviewUnavailable('本地存储模块尚未就绪', false);
        return;
      }
      if (previewWrapEl) {
        previewWrapEl.innerHTML =
          '<div class="aiw-st-card aiw-st-pad aiw-dream-preset-center-empty">' +
            '<div class="aiw-dream-preset-center-slogan">正在加载提示词预览…</div>' +
          '</div>';
      }
      var varContextPromise = (typeof bridge.getVariableContext === 'function')
        ? Promise.resolve().then(function() { return bridge.getVariableContext(); }).catch(function() {
            return { char: '', user: '', story: '' };
          })
        : Promise.resolve({ char: '', user: '', story: '' });

      Promise.all([
        store.getZhiyuPromptPreset(targetPreviewPresetId),
        varContextPromise
      ]).then(function(pair) {
        if (!isStillActive()) return;
        var foundPreset = pair[0];
        var varCtx = pair[1];
        if (!foundPreset) {
          renderFinalPreviewUnavailable('未找到该自定义预设', false);
          return;
        }
        mountFinalPreviewUI(foundPreset, varCtx);
      }).catch(function(err) {
        console.warn('[ZhiyuPreset] load preset for final preview failed:', err);
        if (!isStillActive()) return;
        renderFinalPreviewUnavailable('加载提示词预览失败，请重试', true);
      });
    }

    loadPresetForFinalPreview();
  }

  global.AiWorkspaceZhiyuPresetEditor = {
    renderEditorViewHtml: renderEditorViewHtml,
    mountEditorView: mountEditorView,
    renderModuleCreateViewHtml: renderModuleCreateViewHtml,
    mountModuleCreateView: mountModuleCreateView,
    renderModuleEditViewHtml: renderModuleEditViewHtml,
    mountModuleEditView: mountModuleEditView,
    renderModuleDetailViewHtml: renderModuleDetailViewHtml,
    mountModuleDetailView: mountModuleDetailView,
    renderEntryCreateViewHtml: renderEntryCreateViewHtml,
    mountEntryCreateView: mountEntryCreateView,
    renderEntryDetailViewHtml: renderEntryDetailViewHtml,
    mountEntryDetailView: mountEntryDetailView,
    renderEntryEditViewHtml: renderEntryEditViewHtml,
    mountEntryEditView: mountEntryEditView,
    renderEntryInjectionViewHtml: renderEntryInjectionViewHtml,
    mountEntryInjectionView: mountEntryInjectionView,
    renderEntryPriorityViewHtml: renderEntryPriorityViewHtml,
    mountEntryPriorityView: mountEntryPriorityView,
    renderFinalPreviewViewHtml: renderFinalPreviewViewHtml,
    mountFinalPreviewView: mountFinalPreviewView,
    resolveZhiyuPromptVariables: resolveZhiyuPromptVariables,
    assembleZhiyuPresetFinalPreview: assembleZhiyuPresetFinalPreview,
    formatZhiyuPresetPreviewPlainText: formatZhiyuPresetPreviewPlainText
  };
})(window);
