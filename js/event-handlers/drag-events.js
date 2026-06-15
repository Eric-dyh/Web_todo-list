(function(global) {
  'use strict';

  var TodoApp = global.TodoApp = global.TodoApp || {};
  var Store = TodoApp.TaskStore;
  var Utils = TodoApp.Utils;

  function init() {
    var E = TodoApp.UI.E;
    var lists = [E.overdueList, E.incompleteList, E.completeList];

    // 模块级拖拽状态（所有列表共享）
    var draggedTaskId = null;
    var draggedIsSubtask = false;
    var draggedParentId = null;

    /* ---- dragstart ---- */
    lists.forEach(function(list) {
      list.addEventListener('dragstart', function(e) {
        // Clear multi-selection on drag
        if (TodoApp.MultiSelect) TodoApp.MultiSelect.clearSelection();

        var subtaskItem = e.target.closest('.subtask-item');
        var taskItem = e.target.closest('.task-item');

        if (subtaskItem && subtaskItem.dataset.subtaskId) {
          // 拖拽子任务
          draggedTaskId = subtaskItem.dataset.subtaskId;
          draggedIsSubtask = true;
          draggedParentId = taskItem ? taskItem.dataset.id : null;
          subtaskItem.classList.add('dragging');
        } else if (taskItem && taskItem.dataset.id) {
          // 拖拽主任务
          draggedTaskId = taskItem.dataset.id;
          draggedIsSubtask = false;
          draggedParentId = null;
          taskItem.classList.add('dragging');
        } else {
          return;
        }

        e.dataTransfer.effectAllowed = 'move';
        e.dataTransfer.setData('text/plain', draggedTaskId);
      });
    });

    /* ---- dragover ---- */
    lists.forEach(function(list) {
      list.addEventListener('dragover', function(e) {
        if (!draggedTaskId) return;
        var taskItem = e.target.closest('.task-item');
        if (taskItem && taskItem.dataset.id === draggedTaskId) return;

        if (taskItem) {
          // 悬停在任务项上
          // 不允许拖到自己所属的父任务上
          if (draggedIsSubtask && taskItem.dataset.id === draggedParentId) return;
          // 不允许拖到自己的子任务上（环形检测）
          if (!draggedIsSubtask && isSubtaskOf(draggedTaskId, taskItem.dataset.id)) return;

          e.preventDefault();
          e.dataTransfer.dropEffect = 'move';
          document.querySelectorAll('.task-item.drag-over').forEach(function(el) {
            if (el !== taskItem) el.classList.remove('drag-over');
          });
          document.querySelectorAll('.list-drag-over').forEach(function(el) { el.classList.remove('list-drag-over'); });
          taskItem.classList.add('drag-over');
        } else if (draggedIsSubtask) {
          // 悬停在列表空白区域，且拖拽的是子任务：允许 drop（用于提升为主任务）
          e.preventDefault();
          e.dataTransfer.dropEffect = 'move';
          document.querySelectorAll('.task-item.drag-over').forEach(function(el) { el.classList.remove('drag-over'); });
          document.querySelectorAll('.list-drag-over').forEach(function(el) { el.classList.remove('list-drag-over'); });
          list.classList.add('list-drag-over');
        }
      });
    });

    /* ---- dragleave ---- */
    lists.forEach(function(list) {
      list.addEventListener('dragleave', function(e) {
        var taskItem = e.target.closest('.task-item');
        if (taskItem) taskItem.classList.remove('drag-over');
        // 如果鼠标离开了列表容器本身，移除列表高亮
        var rect = list.getBoundingClientRect();
        if (e.clientX < rect.left || e.clientX > rect.right || e.clientY < rect.top || e.clientY > rect.bottom) {
          list.classList.remove('list-drag-over');
        }
      });
    });

    /* ---- drop ---- */
    lists.forEach(function(list) {
      list.addEventListener('drop', function(e) {
        e.preventDefault();
        document.querySelectorAll('.task-item.drag-over').forEach(function(el) { el.classList.remove('drag-over'); });
        document.querySelectorAll('.list-drag-over').forEach(function(el) { el.classList.remove('list-drag-over'); });
        if (!draggedTaskId) return;

        var targetEl = e.target.closest('.task-item');

        if (draggedIsSubtask) {
          handleSubtaskDrop(targetEl);
        } else {
          handleTaskDrop(targetEl);
        }
      });
    });

    /* ---- 子任务拖放处理 ---- */
    function handleSubtaskDrop(targetEl) {
      // 找到原父任务
      var parentTask = Store.findById(draggedParentId);
      if (!parentTask || !Array.isArray(parentTask.subtasks)) { cleanupDrag(); return; }

      // 找到被拖拽的子任务在原父任务中的索引
      var subtaskIndex = -1;
      var subtaskObj = null;
      for (var i = 0; i < parentTask.subtasks.length; i++) {
        if (parentTask.subtasks[i].id === draggedTaskId) {
          subtaskIndex = i;
          subtaskObj = parentTask.subtasks[i];
          break;
        }
      }
      if (subtaskIndex === -1 || !subtaskObj) { cleanupDrag(); return; }

      if (!targetEl) {
        // 子任务 → 空白区域：提升为独立主任务
        parentTask.subtasks.splice(subtaskIndex, 1);
        // 确保字段完整
        if (!Array.isArray(subtaskObj.subtasks)) subtaskObj.subtasks = [];
        if (typeof subtaskObj.completedAt === 'undefined') subtaskObj.completedAt = null;
        if (typeof subtaskObj.note === 'undefined') subtaskObj.note = '';
        if (!subtaskObj.listId) subtaskObj.listId = parentTask.listId || Store.INBOX_ID;
        Store.tasks.push(subtaskObj);
      } else {
        // 子任务 → 主任务：转移到新父任务
        var targetId = targetEl.dataset.id;
        if (targetId === draggedParentId) { cleanupDrag(); return; } // 同一个父任务，不操作
        var targetTask = Store.findById(targetId);
        if (!targetTask) { cleanupDrag(); return; }

        parentTask.subtasks.splice(subtaskIndex, 1);
        if (!Array.isArray(targetTask.subtasks)) targetTask.subtasks = [];
        // 确保子任务不携带嵌套子任务
        subtaskObj.subtasks = undefined;
        targetTask.subtasks.push(subtaskObj);
      }

      Store._save();
      TodoApp.UI.refreshAfterTaskChange();
      cleanupDrag();
    }

    /* ---- 主任务拖放处理 ---- */
    function handleTaskDrop(targetEl) {
      if (!targetEl) { cleanupDrag(); return; } // 主任务拖到空白区域：不操作

      var targetId = targetEl.dataset.id;
      if (targetId === draggedTaskId) { cleanupDrag(); return; }

      var sourceTask = Store.findById(draggedTaskId);
      if (!sourceTask) { cleanupDrag(); return; }
      if (isSubtaskOf(draggedTaskId, targetId)) { cleanupDrag(); return; }

      var targetTask = Store.findById(targetId);
      if (!targetTask) { cleanupDrag(); return; }

      // 若源任务自身有子任务，先将它们提升为独立顶级任务
      if (Array.isArray(sourceTask.subtasks) && sourceTask.subtasks.length > 0) {
        var orphanSubtasks = sourceTask.subtasks;
        sourceTask.subtasks = [];
        for (var i = 0; i < orphanSubtasks.length; i++) {
          var orphan = orphanSubtasks[i];
          if (!Array.isArray(orphan.subtasks)) orphan.subtasks = [];
          if (typeof orphan.completedAt === 'undefined') orphan.completedAt = null;
          if (typeof orphan.note === 'undefined') orphan.note = '';
          Store.tasks.push(orphan);
        }
      }

      // 从顶级任务列表中移除源任务
      Store.deleteTask(draggedTaskId);

      // 转为目标的子任务
      sourceTask.completed = false;
      sourceTask.completedAt = null;
      sourceTask.subtasks = undefined; // 子任务不应有嵌套子任务
      if (!Array.isArray(targetTask.subtasks)) targetTask.subtasks = [];
      targetTask.subtasks.push(sourceTask);

      // 展开目标的子任务区域
      Store.subtaskCollapsed[targetId] = false;

      Store._save();
      TodoApp.UI.refreshAfterTaskChange();
      cleanupDrag();
    }

    /* ---- dragend ---- */
    lists.forEach(function(list) {
      list.addEventListener('dragend', function() { cleanupDrag(); });
    });

    /* ---- 清理拖拽状态 ---- */
    function cleanupDrag() {
      if (draggedTaskId) {
        var el = document.querySelector('.task-item.dragging, .subtask-item.dragging');
        if (el) el.classList.remove('dragging');
      }
      document.querySelectorAll('.task-item.drag-over').forEach(function(el) { el.classList.remove('drag-over'); });
      document.querySelectorAll('.list-drag-over').forEach(function(el) { el.classList.remove('list-drag-over'); });
      draggedTaskId = null;
      draggedIsSubtask = false;
      draggedParentId = null;
    }

    /* ---- 环形检测：checkId 是否是 parentId 的子任务（递归） ---- */
    function isSubtaskOf(parentId, checkId) {
      var parent = Store.findById(parentId);
      if (!parent || !Array.isArray(parent.subtasks)) return false;
      for (var i = 0; i < parent.subtasks.length; i++) {
        if (parent.subtasks[i].id === checkId) return true;
        if (isSubtaskOf(parent.subtasks[i].id, checkId)) return true;
      }
      return false;
    }
  }

  TodoApp.Events = TodoApp.Events || {};
  TodoApp.Events.Drag = { init: init };

})(window);
