(function(global) {
  'use strict';

  var TodoApp = global.TodoApp = global.TodoApp || {};
  var Store = TodoApp.TaskStore;
  var Utils = TodoApp.Utils;

  function getUI() { return TodoApp.UI; }

  var selectedTaskIds = [];
  var lastSelectedTaskId = null;
  var isBoxSelecting = false;
  var boxStartX = 0, boxStartY = 0;
  var selectionBox = null;
  var DRAG_THRESHOLD = 5;
  var mouseDownPos = null;
  var mouseDownTarget = null;
  var isPotentialBoxSelect = false;
  var suppressClickAfterBoxSelect = false;
  var preBoxSelectIds = [];

  function init() {
    var E = TodoApp.UI.E;
    var scrollContainer = document.querySelector('.scrollable-tasks');
    if (!scrollContainer) return;

    /* ---- Box selection on scrollable-tasks ---- */
    scrollContainer.addEventListener('mousedown', function(e) {
      // Only left button
      if (e.button !== 0) return;
      // Don't start on group headers
      if (e.target.closest('.group-header')) return;
      // Only start on genuine blank space — not on task items or subtask items
      if (e.target.closest('.task-item') || e.target.closest('.subtask-item')) return;
      // Exclude interactive elements
      if (e.target.closest('input') || e.target.closest('textarea') ||
          e.target.closest('select') || e.target.closest('button') ||
          e.target.closest('.checkbox') || e.target.closest('.delete-btn') ||
          e.target.closest('.subtask-add-btn') || e.target.closest('.collapse-arrow') ||
          e.target.closest('.inline-edit-input') || e.target.closest('.subtask-inline-input') ||
          e.target.closest('.subtask-checkbox') || e.target.closest('.subtask-delete-btn') ||
          e.target.closest('.tag-pill') || e.target.closest('.task-list-badge') ||
          e.target.closest('.due-date-label') || e.target.closest('.date-edit-input')) return;

      mouseDownPos = { x: e.clientX, y: e.clientY };
      mouseDownTarget = e.target;
      isPotentialBoxSelect = true;
      // Snapshot current selection so we can restore/merge during box select
      preBoxSelectIds = selectedTaskIds.slice();
    });

    document.addEventListener('mousemove', function(e) {
      if (!mouseDownPos) return;
      var dx = e.clientX - mouseDownPos.x;
      var dy = e.clientY - mouseDownPos.y;
      if (!isBoxSelecting) {
        if (!isPotentialBoxSelect) return;
        if (Math.abs(dx) < DRAG_THRESHOLD && Math.abs(dy) < DRAG_THRESHOLD) return;
        // Start box selection after threshold exceeded
        isBoxSelecting = true;
        isPotentialBoxSelect = false;
        document.body.classList.add('no-select');
        boxStartX = mouseDownPos.x;
        boxStartY = mouseDownPos.y;
        if (!selectionBox) {
          selectionBox = document.createElement('div');
          selectionBox.className = 'selection-box';
          document.body.appendChild(selectionBox);
        }
      }
      // Update selection box
      var left = Math.min(boxStartX, e.clientX);
      var top = Math.min(boxStartY, e.clientY);
      var width = Math.abs(e.clientX - boxStartX);
      var height = Math.abs(e.clientY - boxStartY);
      selectionBox.style.left = left + 'px';
      selectionBox.style.top = top + 'px';
      selectionBox.style.width = width + 'px';
      selectionBox.style.height = height + 'px';

      // Highlight tasks within box (merge if Ctrl/Shift held during drag)
      var hasModifier = e.ctrlKey || e.metaKey || e.shiftKey;
      highlightTasksInBox(left, top, width, height, hasModifier);
    });

    document.addEventListener('mouseup', function(e) {
      document.body.classList.remove('no-select');
      if (isBoxSelecting) {
        // Finalize box selection
        isBoxSelecting = false;
        if (selectionBox && selectionBox.parentNode) {
          selectionBox.parentNode.removeChild(selectionBox);
          selectionBox = null;
        }
        updateBulkOpsBar();
        suppressClickAfterBoxSelect = true;
        mouseDownPos = null;
        isPotentialBoxSelect = false;
        return;
      }
      mouseDownPos = null;
      isPotentialBoxSelect = false;
    });

    /* ---- Ctrl/Shift+click on task items ---- */
    scrollContainer.addEventListener('click', function(e) {
      // Suppress click immediately after box selection to prevent clearing
      if (suppressClickAfterBoxSelect) {
        suppressClickAfterBoxSelect = false;
        e.stopPropagation();
        e.preventDefault();
        return;
      }
      var taskItem = e.target.closest('.task-item');
      if (!taskItem) {
        // Click on blank area: clear all selections (unless Ctrl held)
        if (!e.ctrlKey && !e.metaKey) {
          clearSelection();
          Store.selectTask(null);
          getUI().refreshAfterFilterChange();
        }
        return;
      }
      // Don't interfere with checkbox, delete, etc.
      if (e.target.closest('.checkbox') || e.target.closest('.delete-btn') ||
          e.target.closest('.subtask-add-btn') || e.target.closest('.collapse-arrow') ||
          e.target.closest('.inline-edit-input') || e.target.closest('.tag-pill') ||
          e.target.closest('.task-list-badge')) return;

      var id = taskItem.dataset.id;
      if (!id) return;

      if (e.ctrlKey || e.metaKey) {
        // Ctrl+click: toggle this task in selection
        e.preventDefault();
        e.stopPropagation();
        toggleSelection(id);
        lastSelectedTaskId = id;
      } else if (e.shiftKey && lastSelectedTaskId) {
        // Shift+click: range select from lastSelected to current
        e.preventDefault();
        e.stopPropagation();
        rangeSelect(lastSelectedTaskId, id);
      } else {
        // Plain click: clear multi-selection (don't block the click)
        if (selectedTaskIds.length > 0) {
          // Defer DOM mutations (class toggles) to the next animation frame
          // to avoid interfering with the browser's dblclick detection.
          // In week view especially, even lightweight DOM mutations between
          // the two clicks of a dblclick can prevent dblclick from firing.
          var idsToClear = selectedTaskIds.slice();
          selectedTaskIds = [];
          lastSelectedTaskId = null;
          updateBulkOpsBar();
          requestAnimationFrame(function() {
            if (selectedTaskIds.length === 0) {
              updateSelectionVisuals();
            }
          });
        }
        lastSelectedTaskId = id;
      }
    });

    /* ---- Bulk operations ---- */
    if (E.bulkDeleteBtn) {
      E.bulkDeleteBtn.addEventListener('click', function() {
        if (selectedTaskIds.length === 0) return;
        getUI().showConfirmDialog({
          title: '批量删除',
          message: '确定删除选中的 ' + selectedTaskIds.length + ' 个任务吗？',
          warning: '此操作不可撤销',
          buttons: [
            { label: '取消', className: 'secondary', value: null },
            { label: '删除', className: 'primary', value: 'delete' }
          ]
        }).then(function(val) {
          if (val !== 'delete') return;
          for (var i = 0; i < selectedTaskIds.length; i++) {
            Store.deleteTask(selectedTaskIds[i]);
          }
          Store._save();
          clearSelection();
          getUI().refreshAfterTaskChange();
          getUI().Toast.showToast('已删除 ' + selectedTaskIds.length + ' 个任务', 'success');
        });
      });
    }

    if (E.bulkCancelBtn) {
      E.bulkCancelBtn.addEventListener('click', function() { clearSelection(); });
    }

    if (E.bulkMoveBtn) {
      E.bulkMoveBtn.addEventListener('click', function() {
        if (selectedTaskIds.length === 0) return;
        showBulkMoveMenu();
      });
    }

    if (E.bulkSetDateBtn) {
      E.bulkSetDateBtn.addEventListener('click', function() {
        if (selectedTaskIds.length === 0) return;
        showBulkSetDate(selectedTaskIds);
      });
    }

    if (E.bulkNoteBtn) {
      E.bulkNoteBtn.addEventListener('click', function() {
        if (selectedTaskIds.length === 0) return;
        showBulkNoteDialog();
      });
    }

    if (E.bulkTagBtn) {
      E.bulkTagBtn.addEventListener('click', function() {
        if (selectedTaskIds.length === 0) return;
        showBulkTagMenu();
      });
    }

    /* ---- Escape key clears all selection ---- */
    document.addEventListener('keydown', function(e) {
      if (e.key === 'Escape' && selectedTaskIds.length > 0) {
        clearSelection();
      }
    });
  }

  /* ---- Selection helpers ---- */

  function toggleSelection(id) {
    var idx = selectedTaskIds.indexOf(id);
    if (idx !== -1) {
      selectedTaskIds.splice(idx, 1);
    } else {
      selectedTaskIds.push(id);
    }
    lastSelectedTaskId = id;
    updateSelectionVisuals();
    updateBulkOpsBar();
  }

  function rangeSelect(fromId, toId) {
    var allItems = document.querySelectorAll('.task-item');
    var fromIdx = -1, toIdx = -1;
    for (var i = 0; i < allItems.length; i++) {
      if (allItems[i].dataset.id === fromId) fromIdx = i;
      if (allItems[i].dataset.id === toId) toIdx = i;
    }
    if (fromIdx === -1 || toIdx === -1) return;
    var start = Math.min(fromIdx, toIdx);
    var end = Math.max(fromIdx, toIdx);
    for (var j = start; j <= end; j++) {
      var rid = allItems[j].dataset.id;
      if (rid && selectedTaskIds.indexOf(rid) === -1) {
        selectedTaskIds.push(rid);
      }
    }
    lastSelectedTaskId = toId;
    updateSelectionVisuals();
    updateBulkOpsBar();
  }

  function clearSelection() {
    selectedTaskIds = [];
    lastSelectedTaskId = null;
    updateSelectionVisuals();
    updateBulkOpsBar();
  }

  function highlightTasksInBox(bx, by, bw, bh, merge) {
    var taskItems = document.querySelectorAll('.task-item');
    var boxRect = { left: bx, top: by, right: bx + bw, bottom: by + bh };
    var boxIds = [];

    for (var i = 0; i < taskItems.length; i++) {
      // Skip tasks inside collapsed groups
      var groupBody = taskItems[i].closest('.group-body');
      if (groupBody && groupBody.classList.contains('collapsed')) continue;

      var rect = taskItems[i].getBoundingClientRect();
      var overlaps = !(rect.right < boxRect.left || rect.left > boxRect.right ||
                       rect.bottom < boxRect.top || rect.top > boxRect.bottom);
      if (overlaps) {
        var id = taskItems[i].dataset.id;
        if (id) boxIds.push(id);
      }
    }

    if (merge) {
      // Merge box selection with the selection snapshot from before box select started
      selectedTaskIds = preBoxSelectIds.slice();
      for (var j = 0; j < boxIds.length; j++) {
        if (selectedTaskIds.indexOf(boxIds[j]) === -1) {
          selectedTaskIds.push(boxIds[j]);
        }
      }
    } else {
      selectedTaskIds = boxIds;
    }
    updateSelectionVisuals();
    updateBulkOpsBar();
  }

  function updateSelectionVisuals() {
    var taskItems = document.querySelectorAll('.task-item');
    for (var i = 0; i < taskItems.length; i++) {
      var id = taskItems[i].dataset.id;
      if (selectedTaskIds.indexOf(id) !== -1) {
        taskItems[i].classList.add('multi-selected');
      } else {
        taskItems[i].classList.remove('multi-selected');
      }
    }
  }

  function updateBulkOpsBar() {
    var E = TodoApp.UI.E;
    if (!E.bulkOpsBar) return;
    if (selectedTaskIds.length > 0) {
      E.bulkOpsBar.style.display = 'flex';
      E.bulkOpsCount.textContent = '已选中 ' + selectedTaskIds.length + ' 个任务';
    } else {
      E.bulkOpsBar.style.display = 'none';
    }
  }

  /* ---- Bulk operations ---- */

  function showBulkMoveMenu() {
    var allLists = Store.getAllLists();
    var sorted = allLists.slice().sort(function(a, b) {
      if (a.id === Store.INBOX_ID) return -1;
      if (b.id === Store.INBOX_ID) return 1;
      return a.name.localeCompare(b.name, 'zh');
    });

    var items = [];
    for (var i = 0; i < sorted.length; i++) {
      (function(listId, listName) {
        items.push({
          label: listName,
          action: function() {
            for (var j = 0; j < selectedTaskIds.length; j++) {
              Store.updateTaskListId(selectedTaskIds[j], listId);
            }
            Store._save();
            clearSelection();
            getUI().refreshAfterTaskChange();
            getUI().Toast.showToast('已移至 ' + listName, 'success');
          }
        });
      })(sorted[i].id, sorted[i].name);
    }

    var btn = TodoApp.UI.E.bulkMoveBtn;
    if (btn) {
      var rect = btn.getBoundingClientRect();
      TodoApp.ContextMenu.show(rect.left, rect.bottom + 4, items);
    } else {
      TodoApp.ContextMenu.show(window.innerWidth / 2 - 80, window.innerHeight / 2, items);
    }
  }

  function showBulkNoteDialog() {
    getUI().showConfirmDialog({
      title: '批量设置备注',
      message: '将替换选中任务的备注内容（共 ' + selectedTaskIds.length + ' 个）：',
      input: { value: '', placeholder: '输入备注内容...', maxLength: 500 },
      buttons: [
        { label: '取消', className: 'secondary', value: null },
        { label: '替换', className: 'primary', value: 'replace' }
      ]
    }).then(function(result) {
      if (!result || result.button !== 'replace') return;
      var noteText = result.inputValue;
      for (var i = 0; i < selectedTaskIds.length; i++) {
        var task = Store.findById(selectedTaskIds[i]);
        if (task) {
          task.note = noteText;
        }
      }
      Store._save();
      clearSelection();
      getUI().refreshAfterTaskChange();
      getUI().Toast.showToast('已替换 ' + selectedTaskIds.length + ' 个任务的备注', 'success');
    });
  }

  function showBulkTagMenu() {
    var tagList = Utils.collectAllUniqueTags(Store.getAllTasks());

    if (tagList.length === 0) {
      getUI().Toast.showToast('没有可用的标签', 'info');
      return;
    }

    var items = [];
    for (var t = 0; t < tagList.length; t++) {
      (function(tagPath) {
        items.push({
          label: '#' + tagPath,
          action: function() {
            var count = 0;
            for (var k = 0; k < selectedTaskIds.length; k++) {
              var task = Store.findById(selectedTaskIds[k]);
              if (!task) continue;
              var existing = Utils.extractTags(task.text);
              if (existing.indexOf(tagPath) !== -1) continue;
              var sep = task.text.trim().length > 0 ? ' ' : '';
              task.text = task.text.trim() + sep + '#' + tagPath;
              Store.updateTaskText(task.id, task.text);
              count++;
            }
            if (count > 0) {
              Store._save();
              getUI().refreshAfterTaskChange();
              getUI().Toast.showToast('已为 ' + count + ' 个任务添加标签 #' + tagPath, 'success');
            } else {
              getUI().Toast.showToast('所有选中任务已有此标签', 'info');
            }
            clearSelection();
          }
        });
      })(tagList[t]);
    }

    var btn = TodoApp.UI.E.bulkTagBtn;
    if (btn) {
      var rect = btn.getBoundingClientRect();
      TodoApp.ContextMenu.show(rect.left, rect.bottom + 4, items);
    } else {
      TodoApp.ContextMenu.show(window.innerWidth / 2 - 80, window.innerHeight / 2, items);
    }
  }

  function showBulkSetDate(ids) {
    if (!ids || ids.length === 0) return;

    getUI().showConfirmDialog({
      title: '📅 设置截止日期（' + ids.length + '个任务）',
      inputType: 'date',
      input: {},
      buttons: [
        { label: '清除日期', className: 'secondary', value: 'clear' },
        { label: '取消', className: 'secondary', value: null },
        { label: '确定', className: 'primary', value: 'set' }
      ]
    }).then(function(result) {
      if (!result) return;
      var newDate = result.button === 'clear' ? null : (result.inputValue || null);
      for (var i = 0; i < ids.length; i++) {
        var task = Store.findById(ids[i]);
        if (task) task.dueDate = newDate;
      }
      Store._save();
      clearSelection();
      getUI().refreshAfterTaskChange();
      getUI().Toast.showToast('已更新 ' + ids.length + ' 个任务的截止日期', 'success');
    });
  }

  function bulkDeleteConfirmed() {
    if (selectedTaskIds.length === 0) return;
    getUI().showConfirmDialog({
      title: '批量删除',
      message: '确定删除选中的 ' + selectedTaskIds.length + ' 个任务吗？',
      warning: '此操作不可撤销',
      buttons: [
        { label: '取消', className: 'secondary', value: null },
        { label: '删除', className: 'primary', value: 'delete' }
      ]
    }).then(function(val) {
      if (val !== 'delete') return;
      for (var i = 0; i < selectedTaskIds.length; i++) {
        Store.deleteTask(selectedTaskIds[i]);
      }
      Store._save();
      clearSelection();
      getUI().refreshAfterTaskChange();
      getUI().Toast.showToast('已删除 ' + selectedTaskIds.length + ' 个任务', 'success');
    });
  }

  /* ---- Exports ---- */
  TodoApp.MultiSelect = {
    init: init,
    clearSelection: clearSelection,
    updateSelectionVisuals: updateSelectionVisuals,
    showBulkMoveMenu: showBulkMoveMenu,
    showBulkNoteDialog: showBulkNoteDialog,
    showBulkTagMenu: showBulkTagMenu,
    showBulkSetDate: showBulkSetDate,
    bulkDeleteConfirmed: bulkDeleteConfirmed,
    get selectedIds() { return selectedTaskIds; }
  };

  TodoApp.Events = TodoApp.Events || {};
  TodoApp.Events.MultiSelect = { init: init };

})(window);
