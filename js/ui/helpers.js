(function(global) {
  'use strict';

  var TodoApp = global.TodoApp = global.TodoApp || {};
  var Store = TodoApp.TaskStore;
  var Utils = TodoApp.Utils;
  var DOM = TodoApp.DOM;
  var FileHandler = TodoApp.FileHandler;

  /* ========== Toast ========== */

  var toastTimer = null;

  function showToast(msg, type) {
    var E = DOM.E;
    if (toastTimer) { Utils.clearTimer(toastTimer); toastTimer = null; }
    E.toastEl.textContent = msg;
    E.toastEl.className = 'toast ' + (type || '');
    void E.toastEl.offsetWidth;
    E.toastEl.classList.add('show');
    toastTimer = Utils.registerTimer(setTimeout(function() { E.toastEl.classList.remove('show'); toastTimer = null; }, 2500));
  }

  function updateSaveIndicator(s) {
    var E = DOM.E;
    if (s === 'saving') {
      E.sidebarSaveIndicator.textContent = '● 未保存';
      E.sidebarSaveIndicator.style.color = '#FF9800';
    } else if (s === 'saved') {
      E.sidebarSaveIndicator.textContent = '● 已保存';
      E.sidebarSaveIndicator.style.color = '#4CAF50';
      Utils.registerTimer(setTimeout(function() { if (E.sidebarSaveIndicator.textContent === '● 已保存') E.sidebarSaveIndicator.textContent = ''; }, 2000));
    } else if (s === 'saved-local') {
      E.sidebarSaveIndicator.textContent = '● 已保存（本地）';
      E.sidebarSaveIndicator.style.color = '#4CAF50';
      Utils.registerTimer(setTimeout(function() { if (E.sidebarSaveIndicator.textContent === '● 已保存（本地）') E.sidebarSaveIndicator.textContent = ''; }, 2000));
    }
  }

  TodoApp.UI = TodoApp.UI || {};
  TodoApp.UI.Toast = {
    showToast: showToast,
    updateSaveIndicator: updateSaveIndicator
  };

  /* ========== Confirm Dialog ========== */

  /**
   * showConfirmDialog(options) -> Promise<string|null>
   * options: { title, message, warning?, buttons: [{label, className, value}], input? }
   * Returns the `value` of the clicked button, or null if dismissed.
   * If `input` is truthy, returns { button, inputValue }.
   */
  function showConfirmDialog(options) {
    return new Promise(function(resolve) {
      var overlay = document.createElement('div');
      overlay.className = 'note-modal-overlay';

      var modal = document.createElement('div');
      modal.className = 'note-modal confirm-modal';

      var titleEl = document.createElement('div');
      titleEl.className = 'note-modal-title';
      titleEl.textContent = options.title || '确认';

      modal.appendChild(titleEl);

      if (options.message) {
        var msgEl = document.createElement('div');
        msgEl.className = 'confirm-modal-msg';
        msgEl.textContent = options.message;
        modal.appendChild(msgEl);
      }

      if (options.warning) {
        var warnEl = document.createElement('div');
        warnEl.className = 'confirm-modal-warn';
        warnEl.textContent = options.warning;
        modal.appendChild(warnEl);
      }

      var inputEl = null;
      if (options.input) {
        if (options.inputType === 'textarea') {
          inputEl = document.createElement('textarea');
          inputEl.className = 'note-modal-textarea';
          inputEl.rows = options.input.rows || 4;
        } else if (options.inputType === 'date') {
          inputEl = document.createElement('input');
          inputEl.type = 'date';
          inputEl.className = 'note-modal-input';
          inputEl.style.width = '100%';
          inputEl.style.marginTop = '8px';
        } else {
          inputEl = document.createElement('input');
          inputEl.type = 'text';
          inputEl.className = 'note-modal-input';
        }
        inputEl.value = options.input.value || '';
        if (options.input.placeholder) inputEl.placeholder = options.input.placeholder;
        if (options.input.maxLength) inputEl.maxLength = options.input.maxLength;
        modal.appendChild(inputEl);
      }

      var actions = document.createElement('div');
      actions.className = 'note-modal-actions';

      var buttons = options.buttons || [
        { label: '取消', className: 'secondary', value: null },
        { label: '确认', className: 'primary', value: 'confirm' }
      ];

      var btnEls = [];
      for (var i = 0; i < buttons.length; i++) {
        (function(btn) {
          var btnEl = document.createElement('button');
          btnEl.className = 'note-modal-btn ' + (btn.className || 'secondary');
          btnEl.textContent = btn.label;
          btnEl.addEventListener('click', function() {
            closeModal();
            if (inputEl && btn.value !== null) {
              resolve({ button: btn.value, inputValue: inputEl.value.trim() });
            } else {
              resolve(btn.value);
            }
          });
          actions.appendChild(btnEl);
          btnEls.push(btnEl);
        })(buttons[i]);
      }

      modal.appendChild(actions);
      overlay.appendChild(modal);
      document.body.appendChild(overlay);

      if (inputEl) inputEl.focus();
      else if (btnEls.length > 0) btnEls[0].focus();

      function closeModal() {
        if (overlay.parentNode) overlay.parentNode.removeChild(overlay);
        document.removeEventListener('keydown', onKeydown);
      }

      function onKeydown(e) {
        if (e.key === 'Escape') { e.preventDefault(); closeModal(); resolve(null); }
        if (e.key === 'Enter') {
          // Textarea: Ctrl+Enter to submit, plain Enter for newline
          if (options.inputType === 'textarea' && !e.ctrlKey) return;
          e.preventDefault();
          if (btnEls.length > 0) btnEls[btnEls.length - 1].click();
        }
      }

      overlay.addEventListener('click', function(e) { if (e.target === overlay) { closeModal(); resolve(null); } });
      document.addEventListener('keydown', onKeydown);
    });
  }

  TodoApp.UI.showConfirmDialog = showConfirmDialog;

  /* ========== UI Helpers ========== */

  function forceCommitEditing() {
    var Store = TodoApp.TaskStore;
    if (Store.editingTaskId) {
      var input = document.querySelector('.inline-edit-input');
      if (input) input.blur();
      Store.editingTaskId = null;
    }
  }

  function exitAllEditingModes() {
    forceCommitEditing();
    // Also clean up any remaining inputs that weren't caught by the flag
    var allInputs = document.querySelectorAll('.inline-edit-input');
    for (var i = 0; i < allInputs.length; i++) {
      allInputs[i].blur();
    }
  }

  function updateLockOverlay() {
    var E = DOM.E;
    E.taskInput.disabled = false;
    E.taskDate.disabled = false;
    E.addBtn.disabled = false;

    if (FileHandler.hasFSA && !FileHandler.hasWriteAccess && Store.tasks.length === 0) {
      E.filePromptCard.style.display = 'block';
      var promptText = E.filePromptCard.querySelector('.file-prompt-text');
      if (promptText) promptText.textContent = '未找到数据文件，请打开或新建 JSON 文件以开始使用';
    } else {
      E.filePromptCard.style.display = 'none';
    }
  }

  function renderSidebarFile() {
    var E = DOM.E;
    E.sidebarFileActions.innerHTML = '';

    function addMenuItem(text, icon) {
      var item = document.createElement('button');
      item.className = 'sidebar-file-menu-item';
      item.textContent = (icon || '') + ' ' + text;
      item.dataset.action = text;
      E.sidebarFileActions.appendChild(item);
    }

    if (FileHandler.hasFSA) {
      addMenuItem('打开文件', '📂');

      if (FileHandler.hasWriteAccess) {
        addMenuItem('保存', '💾');
        addMenuItem('另存为...', '📄');
        E.sidebarFileName.textContent = FileHandler.fileName || '';
        E.sidebarFileName.style.color = '#4CAF50';
      } else if (FileHandler.dataSource === 'fetch') {
        addMenuItem('另存为...', '💾');
        E.sidebarFileName.textContent = '临时数据';
        E.sidebarFileName.style.color = '#FF9800';
      } else if (FileHandler.dataSource === 'localstorage') {
        addMenuItem('另存为...', '💾');
        E.sidebarFileName.textContent = '本地缓存';
        E.sidebarFileName.style.color = '#475569';
      } else {
        addMenuItem('另存为...', '💾');
        E.sidebarFileName.textContent = '';
        E.sidebarFileName.style.color = '#475569';
      }
    } else {
      addMenuItem('导入 JSON', '📥');
      addMenuItem('导出 JSON', '📤');
      E.sidebarFileName.textContent = '';
      E.sidebarFileName.style.color = '#475569';
    }

    // Separator + clear cache option (always shown)
    var sep = document.createElement('div');
    sep.className = 'context-menu-separator';
    E.sidebarFileActions.appendChild(sep);
    addMenuItem('清除本地缓存', '🗑️');
  }

  function showWelcomeState() {
    var E = DOM.E;
    E.overdueList.innerHTML = '';
    E.incompleteList.innerHTML = '';
    E.completeList.innerHTML = '';
    E.overdueGroup.style.display = 'none';
    var w = document.createElement('div');
    w.className = 'welcome-state';
    w.innerHTML = '<div class="welcome-icon">&#9989;</div><div class="welcome-title">开始管理你的任务</div><div class="welcome-subtitle">在上方输入框添加任务，使用 #标签 进行分类<br>支持多级标签如 #项目/前端/组件<br>点击左侧标签可快速筛选</div>';
    E.incompleteList.appendChild(w);
    E.incompleteCount.textContent = '(0)';
    E.completeCount.textContent = '(0)';
    E.overdueCount.textContent = '(0)';
  }

  function renderAll() {
    exitAllEditingModes();
    TodoApp.UI.Lists.renderSidebar();
    TodoApp.UI.Tags.renderSidebar();
    TodoApp.UI.Tasks.renderTaskGroups();
    TodoApp.UI.Calendar.renderCalendar();
    if (TodoApp.MultiSelect && TodoApp.MultiSelect.updateSelectionVisuals) {
      TodoApp.MultiSelect.updateSelectionVisuals();
    }
  }

  function refreshAfterFilterChange() {
    forceCommitEditing();
    TodoApp.UI.Tasks.renderTaskGroups();
    if (TodoApp.MultiSelect && TodoApp.MultiSelect.updateSelectionVisuals) {
      TodoApp.MultiSelect.updateSelectionVisuals();
    }
  }

  function refreshAfterTaskChange() {
    forceCommitEditing();
    TodoApp.UI.Lists.renderSidebar();
    TodoApp.UI.Tags.renderSidebar();
    TodoApp.UI.Tasks.renderTaskGroups();
    TodoApp.UI.Calendar.renderCalendar();
    if (TodoApp.MultiSelect && TodoApp.MultiSelect.updateSelectionVisuals) {
      TodoApp.MultiSelect.updateSelectionVisuals();
    }
  }

  /* Lightweight refresh: update counts and calendar dots without rebuilding trees/lists.
     Use this when only task counts or dates changed, not tag/list structure. */
  function refreshCounts() {
    TodoApp.UI.Lists.updateListCounts();
    TodoApp.UI.Tags.updateTagCounts();
    TodoApp.UI.Calendar.updateCalendarDots();
  }

  TodoApp.UI.initDOMCache = DOM.init;
  Object.defineProperty(TodoApp.UI, 'E', { get: function() { return DOM.E; } });
  TodoApp.UI.updateLockOverlay = updateLockOverlay;
  TodoApp.UI.renderSidebarFile = renderSidebarFile;
  TodoApp.UI.showWelcomeState = showWelcomeState;
  TodoApp.UI.renderAll = renderAll;
  TodoApp.UI.refreshAfterFilterChange = refreshAfterFilterChange;
  TodoApp.UI.refreshAfterTaskChange = refreshAfterTaskChange;
  TodoApp.UI.refreshCounts = refreshCounts;

})(window);
