(function(global) {
  'use strict';

  var TodoApp = global.TodoApp = global.TodoApp || {};
  var Store = TodoApp.TaskStore;
  var Utils = TodoApp.Utils;

  function getUI() { return TodoApp.UI; }
  function getRender() { return TodoApp.TaskRender; }
  function getEdit() { return TodoApp.TaskEdit; }

  /* ========== Event Wiring ========== */

  function init() {
    var E = TodoApp.UI.E;
    wireAddTask(E);
    wireTaskGroups(E);
    wireClearCompleted(E);
    wirePostponeToday(E);
    // Remove tooltip on scroll
    var scrollContainer = document.querySelector('.scrollable-tasks');
    if (scrollContainer) {
      scrollContainer.addEventListener('scroll', getRender().removeTaskTooltip, { passive: true });
    }
  }

  function wireAddTask(E) {
    E.addBtn.addEventListener('click', function() {
      var tx = E.taskInput.value;
      if (!tx.trim()) return;
      var dv = E.taskDate.value || null;
      var lid = E.taskListSelect ? E.taskListSelect.value : Store.INBOX_ID;

      // Auto-append current tag filter if active
      var currentFilter = Store.currentFilter;
      if (currentFilter) {
        var escaped = Utils.escapeRegex(currentFilter);
        var hasTag = new RegExp('#' + escaped + '(?=\\s|#|$)').test(tx.trim());
        if (!hasTag) { tx = tx.trim() + ' #' + currentFilter; }
      }

      var tsk = Store.addTask(tx, dv, lid);
      if (tsk) {
        Store._save();
        E.taskInput.value = '';
        E.taskInput.focus();
        getUI().refreshAfterTaskChange();
      }
    });
    E.taskInput.addEventListener('keydown', function(e) {
      if (e.key === 'Enter') { e.preventDefault(); E.addBtn.click(); }
    });
  }

  /* ---- Group header collapse/expand animation ---- */
  function _toggleGroupCollapse(header, body) {
    var isCollapsed = body.classList.contains('collapsed');
    if (body._endHandler) {
      body.removeEventListener('transitionend', body._endHandler);
      body._endHandler = null;
    }
    if (isCollapsed) {
      // EXPAND: 0 → natural height
      body.classList.remove('collapsed');
      body.style.maxHeight = '';
      var targetH = body.scrollHeight;
      body.style.maxHeight = '0px';
      void body.offsetHeight;
      body.style.maxHeight = targetH + 'px';
      body._endHandler = function(ev) {
        if (ev.propertyName !== 'max-height') return;
        body.removeEventListener('transitionend', body._endHandler);
        body._endHandler = null;
        body.style.maxHeight = '';
      };
      body.addEventListener('transitionend', body._endHandler);
      header.classList.remove('collapsed');
    } else {
      // COLLAPSE: freeze current height → 0
      var currentH = body.getBoundingClientRect().height;
      body.style.transition = 'none';
      body.style.maxHeight = currentH + 'px';
      void body.offsetHeight;
      body.style.transition = '';
      void body.offsetHeight;
      body.style.maxHeight = '0px';
      body._endHandler = function(ev) {
        if (ev.propertyName !== 'max-height') return;
        body.removeEventListener('transitionend', body._endHandler);
        body._endHandler = null;
        body.classList.add('collapsed');
      };
      body.addEventListener('transitionend', body._endHandler);
      header.classList.add('collapsed');
    }
  }

  /* ---- Task click routing (returns true if handled) ---- */
  function _handleTaskAction(e, taskItem, id) {
    var UI = getUI();
    var Render = getRender();
    var Edit = getEdit();

    if (e.target.closest('.subtask-add-btn')) { e.stopPropagation(); Edit.startAddSubtask(taskItem, id); return true; }
    if (e.target.closest('.collapse-arrow')) {
      e.stopPropagation();
      var arrow = e.target.closest('.collapse-arrow');
      var sContainer = taskItem.querySelector('.subtask-container');
      if (sContainer) { Store.subtaskCollapsed[id] = !Store.subtaskCollapsed[id]; sContainer.classList.toggle('collapsed'); arrow.textContent = Store.subtaskCollapsed[id] ? '▶' : '▼'; }
      return true;
    }
    if (e.target.closest('.subtask-checkbox')) {
      e.stopPropagation();
      var sItem = e.target.closest('.subtask-item');
      Store.toggleSubtask(id, sItem.dataset.subtaskId);
      Store._save();
      Render.updateSubtaskToggleInPlace(id, sItem.dataset.subtaskId);
      UI.refreshCounts();
      return true;
    }
    if (e.target.closest('.subtask-delete-btn')) {
      e.stopPropagation();
      var sItem2 = e.target.closest('.subtask-item');
      deleteSubtaskWithAnimation(sItem2, id, sItem2.dataset.subtaskId);
      return true;
    }
    if (e.target.closest('.subtask-inline-input')) return true;
    if (e.target.closest('.tag-pill')) {
      e.stopPropagation();
      var pill = e.target.closest('.tag-pill');
      var fp = pill.dataset.tagPath || pill.title;
      if (fp) { Store.setFilter(fp); TodoApp.UI.renderAll(); }
      return true;
    }
    if (e.target.closest('.task-list-badge')) {
      e.stopPropagation();
      var lid = e.target.closest('.task-list-badge').dataset.listId;
      if (lid) { Store.setListFilter(lid); TodoApp.UI.renderAll(); }
      return true;
    }
    if (e.target.closest('.checkbox')) { e.stopPropagation(); Store.toggleTask(id); Store._save(); UI.refreshAfterTaskChange(); return true; }
    if (e.target.closest('.delete-btn')) { e.stopPropagation(); deleteWithAnimation(taskItem, id); return true; }
    if (e.target.closest('.inline-edit-input') || e.target.closest('.task-pills') || e.target.closest('.date-edit-input')) return true;
    return false;
  }

  /* ---- Task dblclick routing (returns true if handled) ---- */
  function _handleTaskDblAction(e, taskItem, id) {
    var Edit = getEdit();

    var stText = e.target.closest('.subtask-text');
    if (stText) {
      e.preventDefault(); e.stopPropagation();
      var sItem = e.target.closest('.subtask-item');
      if (sItem && sItem.dataset.subtaskId) Edit.startSubtaskEdit(id, sItem.dataset.subtaskId);
      return true;
    }
    var stDate = e.target.closest('.subtask-date');
    if (stDate) {
      e.preventDefault(); e.stopPropagation();
      var sItem2 = e.target.closest('.subtask-item');
      if (sItem2 && sItem2.dataset.subtaskId) Edit.startSubtaskDateEdit(id, sItem2.dataset.subtaskId);
      return true;
    }
    var dateLabel = e.target.closest('.due-date-label');
    if (dateLabel) { e.preventDefault(); e.stopPropagation(); Edit.startDateEdit(id); return true; }
    var pill = e.target.closest('.tag-pill');
    if (pill) {
      e.preventDefault(); e.stopPropagation();
      var fp = pill.dataset.tagPath || pill.title;
      if (fp) { Store.setFilter(fp); TodoApp.UI.renderAll(); }
      return true;
    }
    var badge = e.target.closest('.task-list-badge');
    if (badge) {
      e.preventDefault(); e.stopPropagation();
      var lid = badge.dataset.listId;
      if (lid) { Store.setListFilter(lid); TodoApp.UI.renderAll(); }
      return true;
    }
    return false;
  }

  function wireTaskGroups(E) {
    var Render = getRender();
    var clickTimer = null;
    var isEditing = false;
    var scrollable = document.querySelector('.scrollable-tasks');

    scrollable.addEventListener('click', function(e) {
      var header = e.target.closest('.group-header');
      if (header && !e.target.closest('button')) {
        _toggleGroupCollapse(header, header.nextElementSibling);
        return;
      }
      var taskItem = e.target.closest('.task-item');
      if (!taskItem) return;
      if (e.target.closest('.inline-edit-input') || e.target.closest('.inline-edit-textarea')) return;

      var id = taskItem.dataset.id;
      if (_handleTaskAction(e, taskItem, id)) return;
      if (e.ctrlKey || e.metaKey || e.shiftKey) return;

      // Delayed single-select (cancelled by dblclick)
      if (clickTimer) { Utils.clearTimer(clickTimer); clickTimer = null; }
      var capturedId = id;
      clickTimer = Utils.registerTimer(setTimeout(function() {
        clickTimer = null;
        if (isEditing) return;
        Store.selectTask(capturedId);
        Render.renderTaskGroups();
      }, 300));
    });

    scrollable.addEventListener('dblclick', function(e) {
      var taskItem = e.target.closest('.task-item');
      if (!taskItem) return;
      if (e.ctrlKey || e.metaKey || e.shiftKey) return;
      if (clickTimer) { Utils.clearTimer(clickTimer); clickTimer = null; }

      var id = taskItem.dataset.id;
      if (!id) return;
      isEditing = true;

      if (_handleTaskDblAction(e, taskItem, id)) {
        // tag/list actions reset editing immediately; edits reset after 500ms
        if (!e.target.closest('.tag-pill') && !e.target.closest('.task-list-badge')) {
          Utils.registerTimer(setTimeout(function() { isEditing = false; }, 500));
        } else {
          isEditing = false;
        }
        return;
      }

      // Fallback: double-click anywhere in task-item → edit task text
      e.preventDefault(); e.stopPropagation();
      getEdit().startTaskEdit(id);
      Utils.registerTimer(setTimeout(function() { isEditing = false; }, 500));
    });
  }

  function deleteWithAnimation(el, id) {
    var UI = getUI();
    el.classList.add('removing');
    function onEnd(e) { if (e.target !== el || e.propertyName !== 'opacity') return; el.removeEventListener('animationend', onEnd); finishDelete(el, id); }
    el.addEventListener('animationend', onEnd);
    Utils.registerTimer(setTimeout(function() { el.removeEventListener('animationend', onEnd); if (el.parentNode) finishDelete(el, id); }, 300));
  }

  function finishDelete(el, id) {
    Store.deleteTask(id); Store._save();
    if (el.parentNode) el.parentNode.removeChild(el);
    getUI().refreshAfterTaskChange();
  }

  function deleteSubtaskWithAnimation(el, taskId, subtaskId) {
    var UI = getUI();
    el.classList.add('removing');
    function onEnd(e) { if (e.target !== el || e.propertyName !== 'opacity') return; el.removeEventListener('animationend', onEnd); Store.deleteSubtask(taskId, subtaskId); Store._save(); UI.refreshAfterTaskChange(); }
    el.addEventListener('animationend', onEnd);
    Utils.registerTimer(setTimeout(function() { el.removeEventListener('animationend', onEnd); Store.deleteSubtask(taskId, subtaskId); Store._save(); UI.refreshAfterTaskChange(); }, 300));
  }

  function wireClearCompleted(E) {
    E.clearCompletedBtn.addEventListener('click', function(e) {
      e.stopPropagation();
      var ft = Store.getFilteredTasks();
      var count = ft.completeTasks ? ft.completeTasks.length : 0;
      if (count === 0) { getUI().Toast.showToast('没有已完成的任务', 'info'); return; }
      getUI().showConfirmDialog({
        title: '清空已完成任务',
        message: '确定清空所有 ' + count + ' 个已完成任务吗？',
        warning: '此操作不可撤销',
        buttons: [
          { label: '取消', className: 'secondary', value: null },
          { label: '清空', className: 'primary', value: 'clear' }
        ]
      }).then(function(val) {
        if (val !== 'clear') return;
        Store.clearCompleted(); Store._save();
        getUI().refreshAfterTaskChange();
        getUI().Toast.showToast('已清空所有已完成任务', 'success');
      });
    });
  }

  function wirePostponeToday(E) {
    var btn = E.postponeTodayBtn;
    if (!btn) return;
    btn.addEventListener('click', function(e) {
      e.stopPropagation();
      var todayStr = Utils.getTodayStr();
      var allTasks = Store.getAllTasks();
      var changed = false;
      for (var i = 0; i < allTasks.length; i++) {
        var t = allTasks[i];
        if (!t.completed && t.dueDate && t.dueDate < todayStr) {
          Store.updateTaskDueDate(t.id, todayStr);
          changed = true;
        }
      }
      if (changed) { Store._save(); getUI().refreshAfterTaskChange(); }
    });
  }

  /* ========== Exports ========== */

  TodoApp.TaskEvents = { init: init };

})(window);
