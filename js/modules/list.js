(function(global) {
  'use strict';

  var TodoApp = global.TodoApp = global.TodoApp || {};
  var Store = TodoApp.TaskStore;
  var Utils = TodoApp.Utils;
  var DOM = TodoApp.DOM;

  function getUI() { return TodoApp.UI; }

  /* ========== Rendering ========== */

  function renderSidebar() {
    var E = DOM.E;
    if (!E.listTree) return;
    E.listTree.innerHTML = '';

    var allLists = Store.getAllLists();
    // Filter out inbox, then sort alphabetically
    var sorted = allLists.filter(function(l) { return l.id !== Store.INBOX_ID; }).sort(function(a, b) {
      return a.name.localeCompare(b.name, 'zh');
    });

    var frag = document.createDocumentFragment();
    for (var i = 0; i < sorted.length; i++) {
      frag.appendChild(createListItem(sorted[i]));
    }
    E.listTree.appendChild(frag);

    // Also refresh the task-list-select dropdown
    refreshListSelect();
  }

  function createListItem(list) {
    var div = document.createElement('div');
    div.className = 'list-item' + (Store.currentListId === list.id ? ' active' : '');
    div.dataset.listId = list.id;

    var dot = document.createElement('span');
    dot.className = 'list-item-dot';
    dot.style.backgroundColor = Utils.getListColor(list.id);
    div.appendChild(dot);

    var name = document.createElement('span');
    name.className = 'list-item-name';
    name.textContent = list.name;
    div.appendChild(name);

    var stats = Store.getListStats(list.id);
    var count = document.createElement('span');
    count.className = 'list-item-count';
    count.textContent = String(stats.incomplete);
    div.appendChild(count);

    return div;
  }

  function refreshListSelect() {
    var E = DOM.E;
    if (!E.taskListSelect) return;
    var currentVal = E.taskListSelect.value;
    E.taskListSelect.innerHTML = '';

    var allLists = Store.getAllLists();
    // Inbox first, then user lists alphabetically
    var sorted = allLists.slice().sort(function(a, b) {
      if (a.id === Store.INBOX_ID) return -1;
      if (b.id === Store.INBOX_ID) return 1;
      return a.name.localeCompare(b.name, 'zh');
    });

    for (var i = 0; i < sorted.length; i++) {
      var opt = document.createElement('option');
      opt.value = sorted[i].id;
      opt.textContent = sorted[i].name;
      E.taskListSelect.appendChild(opt);
    }

    // Sync with current view: if a list filter is active, select that list
    var currentListId = Store.currentListId;
    if (currentListId) {
      E.taskListSelect.value = currentListId;
    } else if (currentVal) {
      // No list filter active — restore previous selection if still valid
      E.taskListSelect.value = currentVal;
    } else {
      E.taskListSelect.value = Store.INBOX_ID;
    }
  }

  /* Incremental update: refresh only list counts without rebuilding */
  function updateListCounts() {
    var E = DOM.E;
    if (!E.listTree) return;
    var items = E.listTree.querySelectorAll('.list-item[data-list-id]');
    for (var i = 0; i < items.length; i++) {
      var listId = items[i].dataset.listId;
      var countEl = items[i].querySelector('.list-item-count');
      if (countEl && listId) {
        var stats = Store.getListStats(listId);
        countEl.textContent = String(stats.incomplete);
      }
    }
  }

  /* ========== Event Wiring ========== */

  function init() {
    var E = TodoApp.UI.E;
    wireListTree(E);
    wireAddList(E);
  }

  function wireListTree(E) {
    if (!E.listTree) return;

    E.listTree.addEventListener('click', function(e) {
      var item = e.target.closest('.list-item');
      if (!item) return;
      var listId = item.dataset.listId;
      if (!listId) return;
      if (Store.currentListId === listId && Store.currentTab === 'all') return;

      // Clear multi-select on view switch
      if (TodoApp.MultiSelect && TodoApp.MultiSelect.clearSelection) {
        TodoApp.MultiSelect.clearSelection();
      }

      // Set list filter (preserve tag filter for coexistence)
      Store.setListFilter(listId);
      Store.setTab('all');
      Store.selectTask(null);
      // Sync dropdown
      if (E.taskListSelect) E.taskListSelect.value = listId;
      // Update nav active states
      getUI().Tags.updateNavActive();
      getUI().renderAll();
    });

    // Double-click: clear all other filters, keep only this list
    E.listTree.addEventListener('dblclick', function(e) {
      var item = e.target.closest('.list-item');
      if (!item) return;
      var listId = item.dataset.listId;
      if (!listId) return;

      // Clear multi-select on view switch
      if (TodoApp.MultiSelect && TodoApp.MultiSelect.clearSelection) {
        TodoApp.MultiSelect.clearSelection();
      }

      Store.setListFilter(listId);
      Store.setFilter(null);
      Store.setDateFilter(null);
      Store.setTab('all');
      Store.selectTask(null);
      if (E.taskListSelect) E.taskListSelect.value = listId;
      getUI().renderAll();
    });

    // Right-click context menu for list items
    E.listTree.addEventListener('contextmenu', function(e) {
      var item = e.target.closest('.list-item');
      if (!item) return;
      e.preventDefault();
      var listId = item.dataset.listId;
      if (!listId) return;
      showListContextMenu(e.clientX, e.clientY, listId);
    });

    // Drag-over support: allow tasks to be dropped onto list items
    E.listTree.addEventListener('dragover', function(e) {
      var item = e.target.closest('.list-item');
      if (!item) return;
      e.preventDefault();
      e.dataTransfer.dropEffect = 'move';
      // Visual feedback
      document.querySelectorAll('.list-item.list-drag-over').forEach(function(el) {
        if (el !== item) el.classList.remove('list-drag-over');
      });
      item.classList.add('list-drag-over');
    });

    E.listTree.addEventListener('dragleave', function(e) {
      var item = e.target.closest('.list-item');
      if (item) item.classList.remove('list-drag-over');
    });

    E.listTree.addEventListener('drop', function(e) {
      e.preventDefault();
      var item = e.target.closest('.list-item');
      document.querySelectorAll('.list-item.list-drag-over').forEach(function(el) { el.classList.remove('list-drag-over'); });
      if (!item) return;
      var listId = item.dataset.listId;
      var taskId = e.dataTransfer.getData('text/plain');
      if (!listId || !taskId) return;
      // Only handle main task drops (not subtasks)
      var task = Store.findById(taskId);
      if (!task) return;
      Store.updateTaskListId(taskId, listId);
      Store._save();
      getUI().refreshAfterTaskChange();
      var listObj = Store.getListById(listId);
      getUI().Toast.showToast('已移至 ' + (listObj ? listObj.name : '清单'), 'success');
    });
  }

  function wireAddList(E) {
    if (!E.addListBtn) return;
    E.addListBtn.addEventListener('click', function(e) {
      e.stopPropagation();
      showCreateListModal();
    });
  }

  /* ========== Create List Modal ========== */

  function showCreateListModal() {
    var overlay = document.createElement('div');
    overlay.className = 'note-modal-overlay';

    var modal = document.createElement('div');
    modal.className = 'note-modal';

    var titleEl = document.createElement('div');
    titleEl.className = 'note-modal-title';
    titleEl.textContent = '📁 新建清单';

    var input = document.createElement('input');
    input.type = 'text';
    input.className = 'note-modal-input';
    input.id = 'new-list-name';
    input.maxLength = 50;
    input.placeholder = '请输入清单名称（不超过50字符）';

    var errorEl = document.createElement('div');
    errorEl.className = 'note-modal-error';

    var actions = document.createElement('div');
    actions.className = 'note-modal-actions';

    var cancelBtn = document.createElement('button');
    cancelBtn.className = 'note-modal-btn secondary';
    cancelBtn.textContent = '取消';

    var createBtn = document.createElement('button');
    createBtn.className = 'note-modal-btn primary';
    createBtn.textContent = '创建';

    actions.appendChild(cancelBtn);
    actions.appendChild(createBtn);
    modal.appendChild(titleEl);
    modal.appendChild(input);
    modal.appendChild(errorEl);
    modal.appendChild(actions);
    overlay.appendChild(modal);
    document.body.appendChild(overlay);

    input.focus();

    function closeModal() {
      if (overlay.parentNode) overlay.parentNode.removeChild(overlay);
      document.removeEventListener('keydown', onKeydown);
    }

    function showError(msg) {
      errorEl.textContent = msg;
      input.style.borderColor = '#ef4444';
    }

    function clearError() {
      errorEl.textContent = '';
      input.style.borderColor = '';
    }

    function validate() {
      var name = input.value.trim();
      if (!name) { showError('清单名称不能为空'); return null; }
      if (name.length > 50) { showError('清单名称不能超过50字符'); return null; }
      // Check duplicate (exclude inbox)
      var allLists = Store.getAllLists();
      for (var i = 0; i < allLists.length; i++) {
        if (allLists[i].id !== Store.INBOX_ID && allLists[i].name === name) {
          showError('清单名称已存在');
          return null;
        }
      }
      return name;
    }

    function create() {
      var name = validate();
      if (!name) return;
      var list = Store.addList(name);
      if (list) {
        Store._save();
        renderSidebar();
        // Auto-select the new list
        Store.setFilter(null);
        Store.setListFilter(list.id);
        Store.setTab('all');
        Store.selectTask(null);
        getUI().renderAll();
        closeModal();
        getUI().Toast.showToast('清单 "' + name + '" 已创建', 'success');
      }
    }

    function onKeydown(e) {
      if (e.key === 'Escape') { e.preventDefault(); closeModal(); }
      if (e.key === 'Enter') { e.preventDefault(); create(); }
    }

    input.addEventListener('input', clearError);
    cancelBtn.addEventListener('click', closeModal);
    createBtn.addEventListener('click', create);
    overlay.addEventListener('click', function(e) { if (e.target === overlay) closeModal(); });
    document.addEventListener('keydown', onKeydown);
  }

  /* ========== List Context Menu ========== */

  function showListContextMenu(x, y, listId) {
    var list = Store.getListById(listId);
    if (!list) return;
    var isInbox = listId === Store.INBOX_ID;

    var items = [];
    if (!isInbox) {
      items.push({ label: '✏️ 重命名清单', action: function() { renameListPrompt(listId); } });
      items.push('---');
      items.push({
        label: '🧹 清空清单',
        action: function() {
          var allTasks = Store.getAllTasks();
          var tasksToDelete = [];
          for (var i = 0; i < allTasks.length; i++) {
            if (allTasks[i].listId === listId) tasksToDelete.push(allTasks[i]);
          }
          var count = tasksToDelete.length;
          if (count === 0) { getUI().Toast.showToast('清单中无任务', 'info'); return; }
          getUI().showConfirmDialog({
            title: '清空清单',
            message: '确定要清空清单 "' + list.name + '" 吗？这将永久删除其中的 ' + count + ' 个任务。',
            warning: '此操作不可撤销！',
            buttons: [
              { label: '取消', className: 'secondary', value: null },
              { label: '清空', className: 'primary', value: 'clear' }
            ]
          }).then(function(val) {
            if (val !== 'clear') return;
            for (var j = 0; j < tasksToDelete.length; j++) {
              Store.deleteTask(tasksToDelete[j].id);
            }
            Store._save();
            getUI().refreshAfterTaskChange();
            getUI().Toast.showToast('已清空 ' + count + ' 个任务', 'success');
          });
        }
      });
      items.push({
        label: '🗑️ 删除清单',
        action: function() {
          var stats = Store.getListStats(listId);
          getUI().showConfirmDialog({
            title: '删除清单',
            message: '确定删除清单 "' + list.name + '" 吗？' + (stats.total > 0 ? '\n清单内有 ' + stats.total + ' 个任务将移入收集箱。' : ''),
            buttons: [
              { label: '取消', className: 'secondary', value: null },
              { label: '移入收集箱', className: 'primary', value: 'move' }
            ]
          }).then(function(val) {
            if (val !== 'move') return;
            Store.deleteList(listId, true);
            Store._save();
            getUI().refreshAfterTaskChange();
            getUI().Toast.showToast('清单已删除，任务已移入收集箱', 'success');
          });
        }
      });
      items.push({
        label: '💥 彻底删除',
        action: function() {
          var stats = Store.getListStats(listId);
          getUI().showConfirmDialog({
            title: '彻底删除',
            message: '确定删除清单 "' + list.name + '" 及其所有 ' + stats.total + ' 个任务吗？',
            warning: '此操作不可恢复！',
            buttons: [
              { label: '取消', className: 'secondary', value: null },
              { label: '彻底删除', className: 'primary', value: 'delete' }
            ]
          }).then(function(val) {
            if (val !== 'delete') return;
            Store.deleteList(listId, false);
            Store._save();
            getUI().refreshAfterTaskChange();
            getUI().Toast.showToast('清单及所有任务已删除', 'success');
          });
        }
      });
    } else {
      items.push({ label: '📥 收集箱（内置清单）', disabled: true, action: function() {} });
    }

    TodoApp.ContextMenu.showAt(x, y, items);
  }

  function renameListPrompt(listId) {
    var list = Store.getListById(listId);
    if (!list || listId === Store.INBOX_ID) return;
    getUI().showConfirmDialog({
      title: '✏️ 重命名清单',
      message: '请输入新的清单名称：',
      input: { value: list.name, placeholder: '清单名称（不超过50字符）', maxLength: 50 },
      buttons: [
        { label: '取消', className: 'secondary', value: null },
        { label: '确认', className: 'primary', value: 'rename' }
      ]
    }).then(function(result) {
      if (!result || result.button !== 'rename') return;
      var newName = result.inputValue;
      if (!newName) { getUI().Toast.showToast('清单名称不能为空', 'error'); return; }
      if (newName.length > 50) { getUI().Toast.showToast('清单名称不能超过50字符', 'error'); return; }
      if (newName === list.name) return;
      Store.renameList(listId, newName);
      Store._save();
      renderSidebar();
      getUI().Toast.showToast('清单已重命名为 "' + newName + '"', 'success');
    });
  }

  /* ========== Exports ========== */

  TodoApp.UI.Lists = {
    renderSidebar: renderSidebar,
    refreshListSelect: refreshListSelect,
    updateListCounts: updateListCounts
  };

  TodoApp.Events = TodoApp.Events || {};
  TodoApp.Events.Lists = { init: init };

})(window);
