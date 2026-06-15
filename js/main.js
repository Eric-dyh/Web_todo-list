(function(global) {
  'use strict';

  var TodoApp = global.TodoApp = global.TodoApp || {};
  var Store = TodoApp.TaskStore;
  var UI = TodoApp.UI;
  var FileHandler = TodoApp.FileHandler;
  var Utils = TodoApp.Utils;

  function init() {
    // 1. Cache all DOM references
    UI.initDOMCache();
    var E = UI.E;

    // 2. Wire save indicator callback
    FileHandler.saveIndicatorFn = UI.Toast.updateSaveIndicator;
    FileHandler.toastFn = UI.Toast.showToast;

    // 3. Wire file-load callback
    FileHandler.onAfterLoad = function(result) {
      if (result.error) { UI.Toast.showToast('JSON格式不正确', 'error'); return; }
      if (result.sourceChanged) {
        if (result.tasks) { Store.init(result.tasks, result.lists || []); Store.saveImmediate(); Store.selectTask(null); }
        UI.renderSidebarFile();
        UI.updateLockOverlay();
        return;
      }
      if (result.tasks && result.fileName) {
        Store.init(result.tasks, result.lists || []);
        Store.saveImmediate();
        Store.selectTask(null);
        UI.renderAll();
        UI.renderSidebarFile();
        UI.updateLockOverlay();
        if (result.sourceType === 'merge') {
          UI.Toast.showToast('已合并 ' + result.fileName + ' (' + result.tasks.length + '个任务)', 'success');
        } else {
          UI.Toast.showToast('已加载 ' + result.fileName + ' (' + result.tasks.length + '个任务)', 'success');
        }
      }
    };

    // 4. Initialize calendar state
    UI.Calendar.initCalendar();
    var today = new Date();
    E.taskDate.value = today.getFullYear() + '-' + String(today.getMonth() + 1).padStart(2, '0') + '-' + String(today.getDate()).padStart(2, '0');

    // 5. Render static UI
    UI.renderSidebarFile();
    UI.Calendar.renderCalendar();
    UI.updateLockOverlay();

    // 6. Show FSA warning if needed
    if (!FileHandler.hasFSA) { E.sidebarFsaWarning.style.display = 'block'; }

    // 7. Wire all event handlers
    TodoApp.Events.init();

    // 8. Auto-load data
    if (FileHandler.hasFSA) {
      FileHandler.autoLoad().then(function(result) {
        Store.init(result.tasks, result.lists || []);
        UI.renderAll();
        UI.renderSidebarFile();
        UI.updateLockOverlay();

        if (result.source === 'handle' && result.fileName) {
          UI.Toast.showToast('已加载 ' + result.fileName + ' (' + result.tasks.length + '个任务)', 'success');
        } else if (result.source === 'fetch') {
          UI.Toast.showToast('已加载 ' + result.fileName + '（只读），保存时将选择文件位置', 'info');
        } else if (result.source === 'localstorage') {
          UI.Toast.showToast('已从本地缓存加载 (' + result.tasks.length + '个任务)', 'success');
        } else {
          UI.showWelcomeState();
          UI.Lists.renderSidebar();
          UI.Tags.renderSidebar();
          UI.Calendar.renderCalendar();
        }
      });
    } else {
      loadFromLocalAndRender();
    }
  }

  function loadFromLocalAndRender() {
    FileHandler.loadData().then(function(result) {
      var tasks = result.tasks || [];
      var lists = result.lists || [];
      Store.init(tasks, lists);
      if (!tasks || tasks.length === 0) {
        UI.showWelcomeState();
        UI.Lists.renderSidebar();
        UI.Tags.renderSidebar();
        UI.Calendar.renderCalendar();
      } else {
        UI.renderAll();
      }
    });
  }

  // Resize handler (reserved for future use)

  // Cleanup on page unload
  window.addEventListener('beforeunload', function() {
    Utils.clearAllTimers();
    Store.saveImmediate();
  });

  // Boot
  init();

})(window);
