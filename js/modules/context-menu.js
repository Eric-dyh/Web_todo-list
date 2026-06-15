(function(global) {
  'use strict';

  var TodoApp = global.TodoApp = global.TodoApp || {};
  var Store = TodoApp.TaskStore;
  var Utils = TodoApp.Utils;

  var menu = null;
  var highlightIdx = -1;
  var menuItems = [];
  var currentTaskEl = null;
  var closingTimer = null;

  /* ---- Menu builders ---- */
  function buildTaskMenu(taskEl) {
    var id = taskEl.dataset.id;
    var task = Store.findById(id);
    if (!task) return null;
    var hasSubs = Array.isArray(task.subtasks) && task.subtasks.length > 0;

    var items = [
      { label: '编辑任务', action: function() { TodoApp.UI.Tasks.startTaskEdit(id); } },
      { label: task.completed ? '取消完成' : '完成任务', action: function() { Store.toggleTask(id); Store._save(); TodoApp.UI.refreshAfterTaskChange(); } },
      '---',
      { label: '📝 修改备注', action: function() { openNoteModal(id, null); } },
      '---'
    ];

    // "Move to list" submenu
    var allLists = Store.getAllLists();
    var sorted = allLists.slice().sort(function(a, b) {
      if (a.id === Store.INBOX_ID) return -1;
      if (b.id === Store.INBOX_ID) return 1;
      return a.name.localeCompare(b.name, 'zh');
    });
    var moveSubItems = [];
    for (var i = 0; i < sorted.length; i++) {
      if (sorted[i].id === (task.listId || Store.INBOX_ID)) continue; // skip current list
      (function(listId, listName) {
        moveSubItems.push({
          label: listName,
          action: function() {
            Store.updateTaskListId(id, listId);
            Store._save();
            TodoApp.UI.refreshAfterTaskChange();
            TodoApp.UI.Toast.showToast('已移至 ' + listName, 'success');
          }
        });
      })(sorted[i].id, sorted[i].name);
    }
    if (moveSubItems.length > 0) {
      items.push({ label: '📁 移动至清单', submenu: moveSubItems });
    }

    // "Add tag" submenu: list all existing tags with toggle support
    var allTags = Utils.collectAllUniqueTags(Store.getAllTasks());
    if (allTags.length > 0) {
      var tagSubItems = [];
      var existingTags = Utils.extractTags(task.text);
      for (var ti = 0; ti < allTags.length; ti++) {
        (function(tagPath) {
          var hasTag = existingTags.indexOf(tagPath) !== -1;
          var tagName = tagPath.split('/').pop();
          tagSubItems.push({
            label: (hasTag ? '✓ ' : '') + tagName,
            action: function() {
              if (hasTag) {
                // Remove tag from task text
                var escaped = Utils.escapeRegex(tagPath);
                var re = new RegExp('#' + escaped + '(?=\\s|#|$)', 'g');
                task.text = task.text.replace(re, '').replace(/\s{2,}/g, ' ').trim();
                Store.updateTaskText(id, task.text);
                Store._save();
                TodoApp.UI.refreshAfterTaskChange();
                TodoApp.UI.Toast.showToast('已移除标签 #' + tagPath, 'success');
              } else {
                var sep = task.text.trim().length > 0 ? ' ' : '';
                task.text = task.text.trim() + sep + '#' + tagPath;
                Store.updateTaskText(id, task.text);
                Store._save();
                TodoApp.UI.refreshAfterTaskChange();
                TodoApp.UI.Toast.showToast('已添加标签 #' + tagPath, 'success');
              }
            }
          });
        })(allTags[ti]);
      }
      items.push({ label: '🏷️ 添加标签', submenu: tagSubItems });
    }

    items.push(
      '---',
      { label: '删除任务', action: function() { var el = document.querySelector('.task-item[data-id="' + id + '"]'); if (el) el.classList.add('removing'); Utils.registerTimer(setTimeout(function() { Store.deleteTask(id); Store._save(); TodoApp.UI.refreshAfterTaskChange(); }, 260)); } },
      { label: '添加子任务', action: function() { var el = document.querySelector('.task-item[data-id="' + id + '"]'); if (el) { var btn = el.querySelector('.subtask-add-btn'); if (btn) btn.click(); } } },
      '---',
      { label: '展开全部', disabled: !hasSubs, action: function() { if (!hasSubs) return; Store.subtaskCollapsed[id] = false; TodoApp.UI.Tasks.rebuildTaskElement(id); } },
      { label: '折叠全部', disabled: !hasSubs, action: function() { if (!hasSubs) return; Store.subtaskCollapsed[id] = true; TodoApp.UI.Tasks.rebuildTaskElement(id); } },
      '---',
      { label: '复制任务文本', action: function() { var rendered = Utils.renderTaskDisplay(task.text, Store.tagColorMap); copyText(rendered.displayText); } },
      { label: '复制任务完整文本', action: function() { copyText(task.text); } }
    );
    return items;
  }

  function buildTagMenu(fullPath) {
    var parts = fullPath.split('/');
    var name = parts[parts.length - 1];
    return [
      { label: '筛选此标签', action: function() { Store.setFilter(fullPath); TodoApp.UI.renderAll(); } },
      '---',
      { label: '重命名标签', action: function() { var label = document.querySelector('.tag-tree-label[data-full-path="' + CSS.escape(fullPath) + '"]'); if (label) { var node = { name: name, fullPath: fullPath }; TodoApp.UI.Tasks.startTagEdit(label, node); } } },
      { label: '删除标签', action: function() { Store.renameTag(fullPath, ''); Store._save(); TodoApp.UI.renderAll(); } },
      '---',
      { label: '复制标签路径', action: function() { copyText(fullPath); } }
    ];
  }

  function buildDateMenu(taskEl) {
    var id = taskEl.dataset.id;
    var task = Store.findById(id);
    if (!task) return null;
    return [
      { label: '修改日期', action: function() { TodoApp.UI.Tasks.startDateEdit(id); } },
      { label: '设为今天', action: function() { var today = Utils.getTodayStr(); Store.updateTaskDueDate(id, today); Store._save(); TodoApp.UI.refreshAfterTaskChange(); } },
      { label: '清除日期', disabled: !task.dueDate, action: function() { Store.updateTaskDueDate(id, null); Store._save(); TodoApp.UI.refreshAfterTaskChange(); } }
    ];
  }

  function buildBlankMenu() {
    return [
      { label: '刷新数据', action: function() { location.reload(); } }
    ];
  }

  function buildBulkMenu(selectedIds) {
    var count = selectedIds.length;
    return [
      { label: '📁 移动到清单 (' + count + '个)', action: function() { TodoApp.MultiSelect.showBulkMoveMenu(); } },
      { label: '📝 批量备注 (' + count + '个)', action: function() { TodoApp.MultiSelect.showBulkNoteDialog(); } },
      { label: '🏷️ 批量标签 (' + count + '个)', action: function() { TodoApp.MultiSelect.showBulkTagMenu(); } },
      { label: '📅 批量设置日期 (' + count + '个)', action: function() { TodoApp.MultiSelect.showBulkSetDate(selectedIds); } },
      '---',
      { label: '🗑️ 批量删除 (' + count + '个)', action: function() { TodoApp.MultiSelect.bulkDeleteConfirmed(); } }
    ];
  }

  function buildSubtaskMenu(taskId, subtaskId) {
    var subtask = Store.findSubtask(taskId, subtaskId);
    if (!subtask) return null;
    return [
      { label: '编辑子任务', action: function() { TodoApp.UI.Tasks.startSubtaskEdit(taskId, subtaskId); } },
      { label: subtask.completed ? '取消完成' : '完成子任务', action: function() { Store.toggleSubtask(taskId, subtaskId); Store._save(); TodoApp.UI.Tasks.updateSubtaskToggleInPlace(taskId, subtaskId); } },
      '---',
      { label: '📝 修改备注', action: function() { openNoteModal(taskId, subtaskId); } },
      '---',
      { label: '修改日期', action: function() { TodoApp.UI.Tasks.startSubtaskDateEdit(taskId, subtaskId); } },
      { label: '清除日期', disabled: !subtask.dueDate, action: function() { Store.updateSubtaskDueDate(taskId, subtaskId, null); Store._save(); TodoApp.UI.refreshAfterTaskChange(); } },
      '---',
      { label: '删除子任务', action: function() { var el = document.querySelector('.subtask-item[data-subtask-id="' + subtaskId + '"]'); if (el) el.classList.add('removing'); Utils.registerTimer(setTimeout(function() { Store.deleteSubtask(taskId, subtaskId); Store._save(); TodoApp.UI.refreshAfterTaskChange(); }, 260)); } },
      { label: '⬆️ 提升为主任务', action: function() { promoteSubtaskToTask(taskId, subtaskId); } },
      '---',
      { label: '复制子任务文本', action: function() { var rendered = Utils.renderTaskDisplay(subtask.text, Store.tagColorMap); copyText(rendered.displayText); } },
      { label: '复制子任务完整文本', action: function() { copyText(subtask.text); } }
    ];
  }

  /* ---- Promote subtask to main task ---- */
  function promoteSubtaskToTask(taskId, subtaskId) {
    var subtask = Store.findSubtask(taskId, subtaskId);
    if (!subtask) return;
    var parentTask = Store.findById(taskId);
    var newTask = {
      id: subtask.id,
      text: subtask.text,
      completed: false,
      dueDate: subtask.dueDate || null,
      createdAt: subtask.createdAt || Date.now(),
      completedAt: null,
      note: subtask.note || '',
      subtasks: [],
      listId: parentTask ? (parentTask.listId || Store.INBOX_ID) : Store.INBOX_ID
    };
    Store.deleteSubtask(taskId, subtaskId);
    var allTasks = Store.getAllTasks();
    allTasks.unshift(newTask);
    Store._save();
    TodoApp.UI.refreshAfterTaskChange();
  }

  /* ---- Menu lifecycle ---- */
  function show(x, y, items) {
    close();
    if (!items || items.length === 0) return;
    menuItems = items;
    highlightIdx = -1;
    for (var i = 0; i < menuItems.length; i++) { if (menuItems[i] !== '---' && !menuItems[i].disabled) { highlightIdx = i; break; } }

    menu = document.createElement('div');
    menu.className = 'context-menu';
    menu.setAttribute('role', 'menu');
    menu.tabIndex = -1;

    for (var j = 0; j < menuItems.length; j++) {
      if (menuItems[j] === '---') {
        var sep = document.createElement('div'); sep.className = 'context-menu-separator'; menu.appendChild(sep);
      } else {
        var item = document.createElement('div');
        item.className = 'context-menu-item';
        item.setAttribute('role', 'menuitem');
        item.tabIndex = -1;
        item.dataset.index = String(j);
        if (menuItems[j].disabled) item.classList.add('disabled');
        if (j === highlightIdx) item.classList.add('highlighted');
        item.textContent = menuItems[j].label;

        // Submenu support
        if (Array.isArray(menuItems[j].submenu) && menuItems[j].submenu.length > 0) {
          item.classList.add('has-submenu');
          var subMenu = document.createElement('div');
          subMenu.className = 'context-submenu';
          for (var k = 0; k < menuItems[j].submenu.length; k++) {
            var subItem = document.createElement('div');
            subItem.className = 'context-menu-item';
            subItem.setAttribute('role', 'menuitem');
            if (menuItems[j].submenu[k].disabled) subItem.classList.add('disabled');
            subItem.textContent = menuItems[j].submenu[k].label;
            subItem.dataset.subIndex = String(k);
            subItem.dataset.parentIndex = String(j);
            subMenu.appendChild(subItem);
          }
          item.appendChild(subMenu);
        }

        menu.appendChild(item);
      }
    }

    menu.style.left = x + 'px'; menu.style.top = y + 'px';
    menu.style.visibility = 'hidden'; menu.style.opacity = '0'; menu.style.transform = 'scale(0.95)';
    menu.addEventListener('keydown', onMenuKeydown);
    document.body.appendChild(menu);

    var rect = menu.getBoundingClientRect();
    var vw = window.innerWidth, vh = window.innerHeight;
    if (x + rect.width > vw - 4) menu.style.left = Math.max(4, x - rect.width) + 'px';
    if (y + rect.height > vh - 4) menu.style.top = Math.max(4, y - rect.height) + 'px';

    menu.style.visibility = '';
    requestAnimationFrame(function() { if (!menu) return; menu.style.opacity = '1'; menu.style.transform = 'scale(1)'; menu.focus(); });

    Utils.clearTimer(closingTimer);
    closingTimer = Utils.registerTimer(setTimeout(function() { if (menu) document.addEventListener('mousedown', onClickOutside, true); }, 60));
  }

  function close() {
    Utils.clearTimer(closingTimer);
    document.removeEventListener('mousedown', onClickOutside, true);
    if (menu && menu.parentNode) menu.parentNode.removeChild(menu);
    menu = null; menuItems = []; highlightIdx = -1; currentTaskEl = null;
  }

  function onClickOutside(e) { if (menu && !menu.contains(e.target)) close(); }

  function copyText(text) {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(function() { TodoApp.UI.Toast.showToast('已复制到剪贴板', 'success'); }).catch(function() { fallbackCopy(text); });
    } else { fallbackCopy(text); }
  }

  function fallbackCopy(text) {
    var ta = document.createElement('textarea'); ta.value = text; ta.style.cssText = 'position:fixed;left:-9999px;top:-9999px;opacity:0';
    document.body.appendChild(ta); ta.focus(); ta.select();
    try { document.execCommand('copy'); TodoApp.UI.Toast.showToast('已复制到剪贴板', 'success'); } catch (e) { TodoApp.UI.Toast.showToast('复制失败', 'error'); }
    document.body.removeChild(ta);
  }

  function onMenuKeydown(e) {
    if (!menu) return;
    var len = menuItems.length;
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); close(); return; }
    if (e.key === 'ArrowDown') { e.preventDefault(); e.stopPropagation(); var next = highlightIdx; for (var i = 0; i < len; i++) { next = (next + 1) % len; if (menuItems[next] !== '---' && !menuItems[next].disabled) { highlight(next); break; } } return; }
    if (e.key === 'ArrowUp') { e.preventDefault(); e.stopPropagation(); var prev = highlightIdx; for (var j = 0; j < len; j++) { prev = (prev - 1 + len) % len; if (menuItems[prev] !== '---' && !menuItems[prev].disabled) { highlight(prev); break; } } return; }
    if (e.key === 'Enter') { e.preventDefault(); e.stopPropagation(); if (highlightIdx >= 0 && menuItems[highlightIdx] !== '---' && !menuItems[highlightIdx].disabled) { var fn = menuItems[highlightIdx].action; close(); if (fn) fn(); } return; }
  }

  function highlight(idx) {
    highlightIdx = idx;
    if (!menu) return;
    var items = menu.querySelectorAll('.context-menu-item');
    for (var i = 0; i < items.length; i++) { items[i].classList.toggle('highlighted', parseInt(items[i].dataset.index, 10) === idx); }
    var highlighted = menu.querySelector('.context-menu-item.highlighted');
    if (highlighted) highlighted.scrollIntoView({ block: 'nearest' });
  }

  /* ---- Context menu handler ---- */
  function handleContextMenu(e) {
    var target = e.target;
    if (target.closest('input') || target.closest('textarea')) return;

    // Skip list items (handled by list.js)
    if (target.closest('.list-item')) return;

    var taskItem = target.closest('.task-item');
    var tagNode = target.closest('.tag-tree-node');
    var dateLabel = target.closest('.due-date-label');

    if (tagNode) {
      e.preventDefault();
      var fp = tagNode.dataset.fullPath;
      if (!fp) { var lbl = tagNode.querySelector('.tag-tree-label[data-full-path]'); if (lbl) fp = lbl.dataset.fullPath; }
      if (fp) { var items = buildTagMenu(fp); if (items) show(e.clientX, e.clientY, items); }
      return;
    }

    if (taskItem && dateLabel) {
      e.preventDefault(); currentTaskEl = taskItem;
      var dateItems = buildDateMenu(taskItem);
      if (dateItems) show(e.clientX, e.clientY, dateItems);
      return;
    }

    // 子任务右键菜单（需在主任务检测之前，因为 .subtask-item 是 .task-item 的后代）
    var subtaskItem = target.closest('.subtask-item');
    if (subtaskItem && taskItem) {
      e.preventDefault();
      var subtaskId = subtaskItem.dataset.subtaskId;
      var taskId = taskItem.dataset.id;
      if (subtaskId && taskId) {
        var subtaskItems = buildSubtaskMenu(taskId, subtaskId);
        if (subtaskItems) show(e.clientX, e.clientY, subtaskItems);
      }
      return;
    }

    if (taskItem) {
      // Check multi-select: if right-clicked task is part of selection, show bulk menu
      var multiSelectIds = TodoApp.MultiSelect ? TodoApp.MultiSelect.selectedIds : [];
      var clickedId = taskItem.dataset.id;
      if (multiSelectIds.length > 1 && clickedId && multiSelectIds.indexOf(clickedId) !== -1) {
        e.preventDefault();
        var bulkItems = buildBulkMenu(multiSelectIds);
        show(e.clientX, e.clientY, bulkItems);
        return;
      }
      e.preventDefault(); currentTaskEl = taskItem;
      var taskItems = buildTaskMenu(taskItem);
      if (taskItems) show(e.clientX, e.clientY, taskItems);
      return;
    }

    if (!target.closest('.context-menu')) {
      e.preventDefault();
      var blankItems = buildBlankMenu();
      show(e.clientX, e.clientY, blankItems);
    }
  }

  function performAction(idx) {
    if (idx >= 0 && idx < menuItems.length && menuItems[idx] !== '---' && !menuItems[idx].disabled) {
      var fn = menuItems[idx].action; close(); if (fn) fn();
    } else { close(); }
  }

  /* ---- Note modal ---- */
  function openNoteModal(taskId, subtaskId) {
    close();
    var task = subtaskId ? Store.findSubtask(taskId, subtaskId) : Store.findById(taskId);
    if (!task) return;

    TodoApp.UI.showConfirmDialog({
      title: subtaskId ? '📝 修改子任务备注' : '📝 修改任务备注',
      inputType: 'textarea',
      input: { value: task.note || '', placeholder: '输入备注内容...（Ctrl+Enter 保存）' },
      buttons: [
        { label: '取消', className: 'secondary', value: null },
        { label: '保存', className: 'primary', value: 'save' }
      ]
    }).then(function(result) {
      if (!result || result.button !== 'save') return;
      var noteText = result.inputValue.trim();
      task.note = noteText;
      Store._save();
      TodoApp.UI.Tasks.updateTaskNoteInPlace(taskId);
      TodoApp.UI.Toast.showToast('备注已保存', 'success');
    });
  }

  /* ---- Submenu click handler ---- */
  function handleSubmenuClick(e) {
    var subItem = e.target.closest('.context-submenu .context-menu-item');
    if (!subItem) return false;
    if (subItem.classList.contains('disabled')) return true; // consume event, no action
    var parentIdx = parseInt(subItem.dataset.parentIndex, 10);
    var subIdx = parseInt(subItem.dataset.subIndex, 10);
    if (parentIdx >= 0 && parentIdx < menuItems.length) {
      var parent = menuItems[parentIdx];
      if (Array.isArray(parent.submenu) && subIdx >= 0 && subIdx < parent.submenu.length) {
        var fn = parent.submenu[subIdx].action;
        close();
        if (fn) fn();
        return true;
      }
    }
    close();
    return true;
  }

  /* ---- Event wiring (from context-menu-events.js) ---- */
  function init() {
    var E = TodoApp.UI.E;
    var appContainer = E.appContainer;

    appContainer.addEventListener('contextmenu', function(e) {
      handleContextMenu(e);
    });

    document.addEventListener('click', function(e) {
      // Handle submenu clicks first
      if (menu && handleSubmenuClick(e)) { e.stopPropagation(); return; }

      var item = e.target.closest('.context-menu-item');
      if (!item || item.classList.contains('disabled')) return;
      e.stopPropagation();
      var idx = parseInt(item.dataset.index, 10);
      performAction(idx);
    });

    window.addEventListener('scroll', function() {
      if (menu) close();
    }, true);
  }

  TodoApp.ContextMenu = {
    init: init,
    handleContextMenu: handleContextMenu,
    close: close,
    show: show,
    showAt: show,
    performAction: performAction,
    openNoteModal: openNoteModal,
    get isOpen() { return menu !== null; }
  };

  TodoApp.Events = TodoApp.Events || {};
  TodoApp.Events.ContextMenu = { init: init };

})(window);
