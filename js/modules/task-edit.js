(function(global) {
  'use strict';

  var TodoApp = global.TodoApp = global.TodoApp || {};
  var Store = TodoApp.TaskStore;
  var Utils = TodoApp.Utils;

  function getUI() { return TodoApp.UI; }

  /* ---- Inline editing: subtask text ---- */
  function startSubtaskEdit(taskId, subtaskId) {
    var stEl = document.querySelector('.subtask-item[data-subtask-id="' + subtaskId + '"]');
    if (!stEl) return;
    var textSpan = stEl.querySelector('.subtask-text');
    if (!textSpan) return;
    var subtask = Store.findSubtask(taskId, subtaskId);
    if (!subtask) return;

    var input = document.createElement('input');
    input.type = 'text';
    input.className = 'subtask-inline-input';
    input.value = subtask.text;
    textSpan.parentNode.replaceChild(input, textSpan);
    stEl.draggable = false;
    var parentTask = stEl.closest('.task-item');
    if (parentTask) parentTask.draggable = false;
    input.focus();
    input.select();

    var committed = false;
    function commit() {
      if (committed) return; committed = true;
      stEl.draggable = true;
      if (parentTask) parentTask.draggable = true;
      var nt = input.value.trim();
      if (nt && nt !== subtask.text) { Store.updateSubtaskText(taskId, subtaskId, nt); Store._save(); getUI().refreshAfterTaskChange(); }
      else { if (input.parentNode) input.parentNode.replaceChild(textSpan, input); }
    }
    function cancel() { if (committed) return; committed = true; stEl.draggable = true; if (parentTask) parentTask.draggable = true; if (input.parentNode) input.parentNode.replaceChild(textSpan, input); }
    input.addEventListener('keydown', function(e) { if (e.key === 'Enter') { e.preventDefault(); e.stopPropagation(); commit(); } else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); cancel(); } });
    input.addEventListener('blur', function() { Utils.registerTimer(setTimeout(function() { if (!committed) commit(); }, 10)); });
  }

  /* ---- Inline editing: subtask date ---- */
  function startSubtaskDateEdit(taskId, subtaskId) {
    var stEl = document.querySelector('.subtask-item[data-subtask-id="' + subtaskId + '"]');
    if (!stEl) return;
    var dateLabel = stEl.querySelector('.subtask-date');
    var subtask = Store.findSubtask(taskId, subtaskId);
    if (!subtask) return;
    if (stEl.querySelector('.date-edit-input')) return;

    if (!dateLabel) {
      dateLabel = document.createElement('span');
      dateLabel.className = 'subtask-date';
      var delBtn = stEl.querySelector('.subtask-delete-btn');
      stEl.insertBefore(dateLabel, delBtn);
    }

    var input = document.createElement('input');
    input.type = 'date';
    input.className = 'date-edit-input';
    input.value = subtask.dueDate || '';
    dateLabel.style.display = 'none';
    dateLabel.parentNode.insertBefore(input, dateLabel.nextSibling);
    input.addEventListener('click', function(e) { e.stopPropagation(); });
    input.addEventListener('dblclick', function(e) { e.stopPropagation(); });
    input.focus();

    var committed = false;
    function commit() {
      if (committed) return; committed = true;
      var nd = input.value || null;
      if (input.parentNode) input.parentNode.removeChild(input);
      dateLabel.style.display = '';
      if (nd !== (subtask.dueDate || null)) {
        Store.updateSubtaskDueDate(taskId, subtaskId, nd);
        Store._save();
        if (nd) { dateLabel.dataset.dueDate = nd; dateLabel.textContent = Utils.formatDueDate(nd); dateLabel.className = 'subtask-date'; if (!subtask.completed && nd < Utils.getTodayStr()) dateLabel.classList.add('overdue'); }
        else { dateLabel.remove(); }
        getUI().refreshCounts();
      }
    }
    function cancel() { if (committed) return; committed = true; if (input.parentNode) input.parentNode.removeChild(input); dateLabel.style.display = ''; }
    input.addEventListener('keydown', function(e) { if (e.key === 'Enter') { e.preventDefault(); e.stopPropagation(); commit(); } else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); cancel(); } });
    input.addEventListener('blur', function() { Utils.registerTimer(setTimeout(function() { if (!committed) commit(); }, 10)); });
  }

  /* ---- Inline editing: tag rename ---- */
  function startTagEdit(labelEl, node) {
    var dot = labelEl.querySelector('.tag-tree-dot');
    while (labelEl.lastChild && labelEl.lastChild !== dot) { labelEl.removeChild(labelEl.lastChild); }
    var input = document.createElement('input');
    input.type = 'text'; input.className = 'inline-edit-input'; input.style.fontSize = '13px';
    input.value = node.name;
    labelEl.appendChild(input);
    input.focus(); input.select();

    var committed = false;
    function commit() {
      if (committed) return; committed = true;
      var nn = input.value.trim();
      if (nn !== node.name) { Store.renameTag(node.fullPath, nn); Store._save(); getUI().renderAll(); }
      else { if (input.parentNode) labelEl.removeChild(input); labelEl.appendChild(document.createTextNode(node.name)); }
    }
    function cancel() { if (committed) return; committed = true; if (input.parentNode) labelEl.removeChild(input); labelEl.appendChild(document.createTextNode(node.name)); }
    input.addEventListener('keydown', function(ev) { if (ev.key === 'Enter') { ev.preventDefault(); ev.stopPropagation(); commit(); } else if (ev.key === 'Escape') { ev.preventDefault(); ev.stopPropagation(); cancel(); } });
    input.addEventListener('blur', function() { Utils.registerTimer(setTimeout(function() { if (!committed) commit(); }, 10)); });
  }

  /* ---- Inline editing: task text ---- */
  function startTaskEdit(taskId) {
    if (!taskId) {
      console.warn('[startTaskEdit] No taskId provided');
      return;
    }

    // If another task is currently being edited, force-commit it first
    if (Store.editingTaskId && Store.editingTaskId !== taskId) {
      var staleInput = document.querySelector('.inline-edit-input');
      if (staleInput) {
        staleInput.blur();
        // Give the blur handler a chance to fire synchronously
      }
    }

    // Escape special characters in taskId for CSS selector safety
    var escapedId = taskId.replace(/\\/g, '\\\\').replace(/"/g, '\\"');
    var el = document.querySelector('.task-item[data-id="' + escapedId + '"]');
    if (!el) {
      console.warn('[startTaskEdit] Task element not found for id:', taskId);
      return;
    }
    var textWrap = el.querySelector('.task-text-wrap');
    var existingInput = textWrap ? textWrap.querySelector('.inline-edit-input') : null;
    var textSpan = textWrap ? textWrap.querySelector('.task-text') : null;
    var pillsEl = el.querySelector('.task-pills');

    var task = Store.findById(taskId);
    if (!task) {
      console.warn('[startTaskEdit] Task not found in store for id:', taskId);
      return;
    }
    // Completed tasks are not editable
    if (task.completed) return;

    // If an input already exists, just focus and select it
    if (existingInput) {
      Store.editingTaskId = taskId;
      existingInput.focus();
      existingInput.select();
      return;
    }

    // If .task-text is missing, try rebuilding the task element
    if (!textSpan || !textWrap) {
      console.warn('[startTaskEdit] .task-text or .task-text-wrap missing, rebuilding task element for id:', taskId);
      var render = TodoApp.TaskRender;
      if (render && render.rebuildTaskElement) {
        render.rebuildTaskElement(taskId);
        el = document.querySelector('.task-item[data-id="' + escapedId + '"]');
        if (!el) {
          console.warn('[startTaskEdit] Task element still not found after rebuild for id:', taskId);
          return;
        }
        textWrap = el.querySelector('.task-text-wrap');
        textSpan = textWrap ? textWrap.querySelector('.task-text') : null;
        pillsEl = el.querySelector('.task-pills');
        if (!textSpan) {
          console.warn('[startTaskEdit] .task-text still missing after rebuild for id:', taskId);
          return;
        }
      } else {
        console.warn('[startTaskEdit] TaskRender.rebuildTaskElement not available for id:', taskId);
        return;
      }
    }

    if (!textWrap || !textSpan) {
      console.warn('[startTaskEdit] Cannot edit - textWrap or textSpan missing for id:', taskId);
      return;
    }

    // Hide pills to avoid layout issues
    if (pillsEl) pillsEl.style.display = 'none';

    var input = document.createElement('input');
    input.type = 'text';
    input.className = 'inline-edit-input';
    input.value = task.text;

    textWrap.replaceChild(input, textSpan);
    el.draggable = false;

    input.focus();
    input.select();

    // Mark as currently editing
    Store.editingTaskId = taskId;

    var committed = false;
    function commit() {
      if (committed) return;
      committed = true;
      Store.editingTaskId = null;
      el.draggable = true;
      var newText = input.value.trim();
      if (newText && newText !== task.text) {
        Store.updateTaskText(taskId, newText);
        Store._save();
        getUI().refreshAfterTaskChange();
      } else {
        // Cancel: restore original text element
        if (input.parentNode) {
          textSpan.textContent = task.text;
          input.parentNode.replaceChild(textSpan, input);
        }
        if (pillsEl) pillsEl.style.display = '';
      }
    }

    function cancel() {
      if (committed) return;
      committed = true;
      Store.editingTaskId = null;
      el.draggable = true;
      if (input.parentNode) {
        textSpan.textContent = task.text;
        input.parentNode.replaceChild(textSpan, input);
      }
      if (pillsEl) pillsEl.style.display = '';
    }

    input.addEventListener('keydown', function(e) {
      if (e.key === 'Enter') {
        e.preventDefault();
        e.stopPropagation();
        commit();
      } else if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        cancel();
      }
    });

    input.addEventListener('blur', function() {
      Utils.registerTimer(setTimeout(function() {
        if (!committed) commit();
      }, 0));
    });
  }

  /* ---- Inline editing: task date ---- */
  function startDateEdit(taskId) {
    var el = document.querySelector('.task-item[data-id="' + taskId + '"]');
    if (!el) return;
    var dateLabel = el.querySelector('.due-date-label');
    if (!dateLabel) return;
    var task = Store.findById(taskId);
    if (!task || task.completed) return;
    if (el.querySelector('.date-edit-input')) return;

    var input = document.createElement('input');
    input.type = 'date'; input.className = 'date-edit-input'; input.value = task.dueDate || '';
    dateLabel.style.display = 'none';
    dateLabel.parentNode.insertBefore(input, dateLabel.nextSibling);
    input.addEventListener('click', function(e) { e.stopPropagation(); });
    input.addEventListener('dblclick', function(e) { e.stopPropagation(); });
    input.focus();

    var committed = false;
    function commit() {
      if (committed) return; committed = true;
      var nd = input.value || null;
      if (input.parentNode) input.parentNode.removeChild(input);
      dateLabel.style.display = '';
      if (nd !== (task.dueDate || null)) {
        var todayStr = Utils.getTodayStr();
        var oldGroup = (!task.completed && task.dueDate && task.dueDate < todayStr) ? 'overdue' : (task.completed ? 'complete' : 'incomplete');
        var newGroup = (!task.completed && nd && nd < todayStr) ? 'overdue' : (task.completed ? 'complete' : 'incomplete');
        Store.updateTaskDueDate(taskId, nd);
        Store._save();
        if (oldGroup !== newGroup) {
          getUI().refreshAfterTaskChange();
        } else {
          var render = TodoApp.TaskRender;
          if (render) render.refreshDateLabel(el, taskId);
          getUI().refreshCounts();
        }
      }
    }
    function cancel() { if (committed) return; committed = true; if (input.parentNode) input.parentNode.removeChild(input); dateLabel.style.display = ''; }
    input.addEventListener('keydown', function(e) { if (e.key === 'Enter') { e.preventDefault(); e.stopPropagation(); commit(); } else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); cancel(); } });
    input.addEventListener('blur', function() { Utils.registerTimer(setTimeout(function() { if (!committed) commit(); }, 10)); });
  }

  /* ---- Add subtask input ---- */
  function startAddSubtask(taskEl, taskId) {
    var UI = getUI();
    var sContainer = taskEl.querySelector('.subtask-container');
    if (!sContainer) { var task = Store.findById(taskId); if (!task) return; }
    if (sContainer && sContainer.classList.contains('collapsed')) {
      sContainer.classList.remove('collapsed'); Store.subtaskCollapsed[taskId] = false;
      var arrow = taskEl.querySelector('.collapse-arrow'); if (arrow) arrow.textContent = '▼';
    }

    var inputRow = document.createElement('div'); inputRow.className = 'subtask-item subtask-input-row';
    var input = document.createElement('input'); input.type = 'text'; input.className = 'subtask-inline-input'; input.placeholder = '输入子任务，Enter 确认...';
    inputRow.appendChild(input);

    var inner = taskEl.querySelector('.subtask-container-inner');
    if (!inner) {
      if (sContainer) { inner = document.createElement('div'); inner.className = 'subtask-container-inner'; sContainer.appendChild(inner); }
      else { sContainer = document.createElement('div'); sContainer.className = 'subtask-container'; inner = document.createElement('div'); inner.className = 'subtask-container-inner'; sContainer.appendChild(inner); taskEl.appendChild(sContainer); }
    }
    inner.appendChild(inputRow);
    input.focus();

    var committed = false;
    function commit() { if (committed) return; committed = true; var tx = input.value.trim(); if (inputRow.parentNode) inputRow.parentNode.removeChild(inputRow); if (tx) { Store.addSubtask(taskId, tx); UI.refreshAfterTaskChange(); } else { UI.refreshAfterTaskChange(); } }
    function cancel() { if (committed) return; committed = true; if (inputRow.parentNode) inputRow.parentNode.removeChild(inputRow); if (!taskEl.querySelector('.subtask-item:not(.subtask-input-row)')) { UI.refreshAfterTaskChange(); } }
    input.addEventListener('keydown', function(e) { if (e.key === 'Enter') { e.preventDefault(); e.stopPropagation(); commit(); } else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); cancel(); } });
    input.addEventListener('blur', function() { Utils.registerTimer(setTimeout(function() { if (!committed) commit(); }, 10)); });
  }

  /* ========== Exports ========== */

  TodoApp.TaskEdit = {
    startSubtaskEdit: startSubtaskEdit,
    startSubtaskDateEdit: startSubtaskDateEdit,
    startTagEdit: startTagEdit,
    startTaskEdit: startTaskEdit,
    startDateEdit: startDateEdit,
    startAddSubtask: startAddSubtask
  };

})(window);
