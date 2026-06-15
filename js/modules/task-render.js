(function(global) {
  'use strict';

  var TodoApp = global.TodoApp = global.TodoApp || {};
  var Store = TodoApp.TaskStore;
  var Utils = TodoApp.Utils;
  var DOM = TodoApp.DOM;

  /* ========== Task Group Rendering ========== */

  function renderTaskGroups() {
    var E = DOM.E;
    var ft = Store.getFilteredTasks();

    if (Store.currentTab === 'completed') {
      E.overdueGroup.style.display = 'none';
      E.overdueList.innerHTML = ''; E.overdueCount.textContent = '(0)';
      E.incompleteGroup.style.display = 'none';
      E.incompleteList.innerHTML = ''; E.incompleteCount.textContent = '(0)';
      E.completeGroup.style.display = '';
      E.completeCount.textContent = '(' + ft.completeTasks.length + ')';
      renderTaskList(E.completeList, ft.completeTasks, true, 'complete');
    } else {
      // all / today / week — unified layout: overdue + incomplete
      E.completeGroup.style.display = 'none';
      E.completeList.innerHTML = ''; E.completeCount.textContent = '(0)';

      E.incompleteGroup.style.display = '';
      if (ft.showOverdue) {
        E.overdueGroup.style.display = '';
        E.overdueCount.textContent = '(' + ft.overdueTasks.length + ')';
        renderTaskList(E.overdueList, ft.overdueTasks, false, 'overdue');
      } else {
        E.overdueGroup.style.display = 'none';
        E.overdueList.innerHTML = ''; E.overdueCount.textContent = '(0)';
      }
      E.incompleteCount.textContent = '(' + ft.incompleteTasks.length + ')';
      renderTaskList(E.incompleteList, ft.incompleteTasks, false, 'incomplete');
    }
    adjustGroupBorders();
  }

  function adjustGroupBorders() {
    var groups = document.querySelectorAll('.task-group');
    for (var i = 0; i < groups.length; i++) groups[i].classList.remove('last-visible-group');
    for (var j = groups.length - 1; j >= 0; j--) {
      if (groups[j].style.display !== 'none') { groups[j].classList.add('last-visible-group'); break; }
    }
  }

  function renderTaskList(container, taskList, isComplete, groupType) {
    container.innerHTML = '';
    if (taskList.length === 0) {
      if (groupType !== 'overdue') container.appendChild(createEmptyState(isComplete));
      return;
    }
    var frag = document.createDocumentFragment();
    for (var i = 0; i < taskList.length; i++) {
      frag.appendChild(createTaskElement(taskList[i], isComplete));
    }
    container.appendChild(frag);
  }

  function createEmptyState(isComplete) {
    var d = document.createElement('div');
    d.className = 'empty-state';
    d.innerHTML = isComplete
      ? '<div class="empty-state-icon">&#127881;</div><div class="empty-state-text">还没有已完成的任务</div>'
      : '<div class="empty-state-icon">&#128221;</div><div class="empty-state-text">暂无任务，添加一个吧</div>';
    return d;
  }

  /* ========== Task Element Builders ========== */

  function _buildCollapseArrow(task) {
    var arrow = document.createElement('span');
    arrow.className = 'collapse-arrow';
    arrow.textContent = Store.subtaskCollapsed[task.id] ? '▶' : '▼';
    return arrow;
  }

  function _buildTextWrap(task, isComplete) {
    var textWrap = document.createElement('div');
    textWrap.className = 'task-text-wrap';
    var textSpan = document.createElement('span');
    textSpan.className = 'task-text' + (isComplete ? ' completed-text' : '');
    var rendered = Utils.renderTaskDisplay(task.text, Store.tagColorMap);
    textSpan.textContent = rendered.displayText;
    textWrap.appendChild(textSpan);
    if (task.note && task.note.trim()) {
      var ne = document.createElement('span');
      ne.className = 'task-note';
      ne.textContent = task.note.trim();
      textWrap.appendChild(ne);
    }
    return { textWrap: textWrap, textSpan: textSpan, rendered: rendered };
  }

  function _buildTagPills(pillsArray) {
    if (!pillsArray || pillsArray.length === 0) return null;
    var container = document.createElement('span');
    container.className = 'task-pills';
    for (var i = 0; i < pillsArray.length; i++) {
      var pill = pillsArray[i];
      var el = document.createElement('span');
      el.className = 'tag-pill';
      el.style.background = pill.color.bg;
      el.style.color = pill.color.text;
      el.title = pill.fullPath;
      el.dataset.tagPath = pill.fullPath;
      el.textContent = pill.displayName;
      container.appendChild(el);
    }
    return container;
  }

  function _buildDateLabel(task, isComplete) {
    var fd = Utils.formatDueDate(task.dueDate);
    if (fd === null) return null;
    var label = document.createElement('span');
    label.className = 'due-date-label' + (isComplete ? ' completed-date' : '');
    label.dataset.dueDate = task.dueDate;
    if (!isComplete && task.dueDate && task.dueDate < Utils.getTodayStr()) label.classList.add('overdue');
    label.textContent = fd;
    return label;
  }

  function _buildSubtaskProgress(task) {
    var prog = Store.getSubtaskProgress(task.id);
    var pct = prog.total > 0 ? (prog.done / prog.total) * 100 : 0;
    var allDone = prog.done === prog.total && prog.total > 0;
    var wrapper = document.createElement('div');
    wrapper.className = 'subtask-progress-wrapper';
    var bg = document.createElement('div');
    bg.className = 'subtask-progress-bar-bg';
    var fill = document.createElement('div');
    fill.className = 'subtask-progress-bar-fill' + (allDone ? ' complete' : '');
    fill.style.width = pct + '%';
    bg.appendChild(fill);
    var txt = document.createElement('span');
    txt.className = 'subtask-progress-text';
    txt.textContent = prog.done + '/' + prog.total;
    wrapper.appendChild(bg);
    wrapper.appendChild(txt);
    return wrapper;
  }

  function _buildListBadge(task) {
    if (Store.currentListId !== null || !task.listId || task.listId === Store.INBOX_ID) return null;
    var listObj = Store.getListById(task.listId);
    if (!listObj) return null;
    var c = Utils.getListSoftColor(task.listId);
    var badge = document.createElement('span');
    badge.className = 'task-list-badge';
    badge.textContent = '📂 ' + listObj.name;
    badge.title = listObj.name;
    badge.dataset.listId = task.listId;
    badge.style.backgroundColor = c.bg;
    badge.style.color = c.text;
    return badge;
  }

  function _buildSubtaskList(task) {
    var container = document.createElement('div');
    container.className = 'subtask-container';
    if (Store.subtaskCollapsed[task.id]) container.classList.add('collapsed');
    var inner = document.createElement('div');
    inner.className = 'subtask-container-inner';
    for (var i = 0; i < task.subtasks.length; i++) {
      inner.appendChild(createSubtaskElement(task.subtasks[i]));
    }
    container.appendChild(inner);
    return container;
  }

  function _wireTooltip(textSpan, task) {
    var timer = null, moveHandler = null;
    textSpan.addEventListener('mouseenter', function(e) {
      timer = Utils.registerTimer(setTimeout(function() {
        showTaskTooltip(task, e.clientX, e.clientY);
        moveHandler = function(ev) { moveTaskTooltip(ev.clientX, ev.clientY); };
        textSpan.addEventListener('mousemove', moveHandler);
      }, 400));
    });
    textSpan.addEventListener('mouseleave', function() {
      Utils.clearTimer(timer);
      if (moveHandler) { textSpan.removeEventListener('mousemove', moveHandler); moveHandler = null; }
      removeTaskTooltip();
    });
  }

  /* ========== Element Creation ========== */

  function createTaskElement(task, isComplete) {
    var div = document.createElement('div');
    div.className = 'task-item' + (task.id === Store.selectedTaskId ? ' selected' : '');
    div.dataset.id = task.id;
    div.draggable = true;

    var mainRow = document.createElement('div');
    mainRow.className = 'task-item-main';

    var hasSubtasks = Array.isArray(task.subtasks) && task.subtasks.length > 0;
    if (hasSubtasks) mainRow.appendChild(_buildCollapseArrow(task));

    mainRow.appendChild(_makeCheckbox(isComplete));

    var tw = _buildTextWrap(task, isComplete);
    mainRow.appendChild(tw.textWrap);

    if (hasSubtasks) mainRow.appendChild(_buildSubtaskProgress(task));

    var pillsEl = _buildTagPills(tw.rendered.pillsArray);
    if (pillsEl) mainRow.appendChild(pillsEl);

    var listBadge = _buildListBadge(task);
    if (listBadge) mainRow.appendChild(listBadge);

    var dateLabel = _buildDateLabel(task, isComplete);
    if (dateLabel) mainRow.appendChild(dateLabel);

    mainRow.appendChild(_makeButton('subtask-add-btn', '+', '添加子任务'));
    mainRow.appendChild(_makeButton('delete-btn', '✕', '删除任务'));
    div.appendChild(mainRow);

    if (hasSubtasks) div.appendChild(_buildSubtaskList(task));

    _wireTooltip(tw.textSpan, task);
    return div;
  }

  function _makeCheckbox(isComplete) {
    var cb = document.createElement('span');
    cb.className = 'checkbox' + (isComplete ? ' checked' : '');
    return cb;
  }

  function _makeButton(cls, html, title) {
    var btn = document.createElement('button');
    btn.className = cls;
    btn.innerHTML = html;
    btn.title = title;
    return btn;
  }

  function createSubtaskElement(subtask) {
    var div = document.createElement('div');
    div.className = 'subtask-item' + (subtask.completed ? ' completed' : '');
    div.dataset.subtaskId = subtask.id;
    div.draggable = true;

    var cb = document.createElement('span');
    cb.className = 'subtask-checkbox' + (subtask.completed ? ' checked' : '');

    var textWrap = document.createElement('div');
    textWrap.className = 'task-text-wrap';

    var display = Utils.renderTaskDisplay(subtask.text, Store.tagColorMap);
    var text = document.createElement('span');
    text.className = 'subtask-text' + (subtask.completed ? ' completed-text' : '');
    text.textContent = display.displayText;
    textWrap.appendChild(text);

    if (subtask.note && subtask.note.trim()) {
      var ne = document.createElement('span');
      ne.className = 'subtask-note';
      ne.textContent = subtask.note.trim();
      textWrap.appendChild(ne);
    }

    var pillsEl = null;
    if (display.pillsArray.length > 0) {
      pillsEl = document.createElement('span');
      pillsEl.className = 'subtask-pills';
      for (var p = 0; p < display.pillsArray.length; p++) {
        var pill = display.pillsArray[p];
        var pillEl = document.createElement('span');
        pillEl.className = 'subtask-pill';
        pillEl.style.background = pill.color.bg;
        pillEl.style.color = pill.color.text;
        pillEl.title = pill.fullPath;
        pillEl.textContent = pill.displayName;
        pillsEl.appendChild(pillEl);
      }
    }

    var dateLabel = null;
    if (subtask.dueDate) {
      dateLabel = document.createElement('span');
      dateLabel.className = 'subtask-date';
      dateLabel.dataset.dueDate = subtask.dueDate;
      if (!subtask.completed && subtask.dueDate < Utils.getTodayStr()) dateLabel.classList.add('overdue');
      dateLabel.textContent = Utils.formatDueDate(subtask.dueDate);
    }

    var del = document.createElement('button');
    del.className = 'subtask-delete-btn';
    del.innerHTML = '&#10005;';
    del.title = '删除子任务';

    div.appendChild(cb);
    div.appendChild(textWrap);
    if (pillsEl) div.appendChild(pillsEl);
    if (dateLabel) div.appendChild(dateLabel);
    div.appendChild(del);
    return div;
  }

  /* ========== In-place Updates ========== */

  function updateSubtaskToggleInPlace(taskId, subtaskId) {
    var stEl = document.querySelector('.subtask-item[data-subtask-id="' + subtaskId + '"]');
    if (!stEl) return;
    var cb = stEl.querySelector('.subtask-checkbox');
    var tx = stEl.querySelector('.subtask-text');
    var subtask = Store.findSubtask(taskId, subtaskId);
    if (!subtask) return;
    if (cb) { if (subtask.completed) cb.classList.add('checked'); else cb.classList.remove('checked'); }
    if (tx) { if (subtask.completed) tx.classList.add('completed-text'); else tx.classList.remove('completed-text'); }
    if (subtask.completed) stEl.classList.add('completed'); else stEl.classList.remove('completed');
    updateProgressCountInPlace(taskId);
  }

  function updateProgressCountInPlace(taskId) {
    var taskEl = document.querySelector('.task-item[data-id="' + taskId + '"]');
    if (!taskEl) return;
    var prog = Store.getSubtaskProgress(taskId);
    var percent = prog.total > 0 ? (prog.done / prog.total) * 100 : 0;
    var fill = taskEl.querySelector('.subtask-progress-bar-fill');
    var textSpan = taskEl.querySelector('.subtask-progress-text');
    if (fill) fill.style.width = percent + '%';
    if (textSpan) textSpan.textContent = prog.done + '/' + prog.total;
    var isAllDone = prog.done === prog.total && prog.total > 0;
    if (fill) {
      if (isAllDone) fill.classList.add('complete');
      else fill.classList.remove('complete');
    }
  }

  function updateTaskElementInPlace(id) {
    var task = Store.findById(id);
    if (!task) return;
    var el = document.querySelector('.task-item[data-id="' + id + '"]');
    if (!el) return;
    var cb = el.querySelector('.checkbox');
    if (cb) { if (task.completed) cb.classList.add('checked'); else cb.classList.remove('checked'); }
    var ts = el.querySelector('.task-text');
    if (ts) { if (task.completed) ts.classList.add('completed-text'); else ts.classList.remove('completed-text'); }
    var dl = el.querySelector('.due-date-label');
    if (dl && !task.completed && task.dueDate && task.dueDate < Utils.getTodayStr()) dl.classList.add('overdue');
    else if (dl) dl.classList.remove('overdue');
  }

  function rebuildTaskElement(id) {
    var task = Store.findById(id);
    if (!task) return;
    var el = document.querySelector('.task-item[data-id="' + id + '"]');
    if (!el) return;
    var newEl = createTaskElement(task, task.completed);
    el.parentNode.replaceChild(newEl, el);
  }

  function updateTaskNoteInPlace(taskId) {
    var task = Store.findById(taskId);
    if (!task) return;
    var el = document.querySelector('.task-item[data-id="' + taskId + '"]');
    if (!el) return;
    var textWrap = el.querySelector('.task-text-wrap');
    if (!textWrap) return;
    var existingNote = textWrap.querySelector('.task-note');
    if (task.note && task.note.trim()) {
      if (existingNote) { existingNote.textContent = task.note.trim(); }
      else { var ne = document.createElement('span'); ne.className = 'task-note'; ne.textContent = task.note.trim(); textWrap.appendChild(ne); }
    } else { if (existingNote) existingNote.remove(); }
  }

  function refreshDateLabel(taskEl, taskId) {
    var task = Store.findById(taskId);
    if (!task) return;
    var dateLabel = taskEl.querySelector('.due-date-label');
    var fd = Utils.formatDueDate(task.dueDate);
    if (fd === null) { if (dateLabel) dateLabel.remove(); return; }
    if (!dateLabel) {
      dateLabel = document.createElement('span'); dateLabel.className = 'due-date-label';
      var insertBefore = taskEl.querySelector('.subtask-add-btn');
      if (!insertBefore) insertBefore = taskEl.querySelector('.delete-btn');
      if (insertBefore && insertBefore.parentNode) insertBefore.parentNode.insertBefore(dateLabel, insertBefore);
    }
    dateLabel.dataset.dueDate = task.dueDate; dateLabel.textContent = fd;
    dateLabel.className = 'due-date-label';
    if (task.completed) dateLabel.classList.add('completed-date');
    if (!task.completed && task.dueDate && task.dueDate < Utils.getTodayStr()) dateLabel.classList.add('overdue');
  }

  /* ========== Tooltip ========== */

  var activeTooltip = null;

  function showTaskTooltip(task, mx, my) {
    removeTaskTooltip();
    var tip = document.createElement('div');
    tip.className = 'task-tooltip';

    var rendered = Utils.renderTaskDisplay(task.text, Store.tagColorMap);
    var titleEl = document.createElement('div');
    titleEl.className = 'task-tooltip-title';
    titleEl.textContent = rendered.displayText;
    tip.appendChild(titleEl);

    if (task.note && task.note.trim()) {
      var noteEl = document.createElement('div');
      noteEl.className = 'task-tooltip-note';
      noteEl.textContent = task.note.trim();
      tip.appendChild(noteEl);
    }

    var metaParts = [];
    if (task.listId && task.listId !== Store.INBOX_ID) {
      var listObj = Store.getListById(task.listId);
      if (listObj) metaParts.push('📂 ' + listObj.name);
    }
    if (task.dueDate) { metaParts.push('📅 ' + task.dueDate); }
    if (metaParts.length > 0) {
      var metaEl = document.createElement('div');
      metaEl.className = 'task-tooltip-meta';
      metaEl.textContent = metaParts.join('  ·  ');
      tip.appendChild(metaEl);
    }

    document.body.appendChild(tip);
    activeTooltip = tip;
    positionTooltip(tip, mx, my);
  }

  function moveTaskTooltip(mx, my) {
    if (activeTooltip) positionTooltip(activeTooltip, mx, my);
  }

  function positionTooltip(tip, mx, my) {
    var tipRect = tip.getBoundingClientRect();
    var left = mx + 15;
    var top = my + 20;
    if (left + tipRect.width > window.innerWidth - 12) left = mx - tipRect.width - 15;
    if (left < 8) left = 8;
    if (top + tipRect.height > window.innerHeight - 12) top = my - tipRect.height - 20;
    if (top < 8) top = 8;
    tip.style.left = left + 'px';
    tip.style.top = top + 'px';
  }

  function removeTaskTooltip() {
    if (activeTooltip) {
      if (activeTooltip.parentNode) activeTooltip.parentNode.removeChild(activeTooltip);
      activeTooltip = null;
    }
  }

  /* ========== Exports ========== */

  TodoApp.TaskRender = {
    renderTaskGroups: renderTaskGroups,
    renderTaskList: renderTaskList,
    createTaskElement: createTaskElement,
    createSubtaskElement: createSubtaskElement,
    updateSubtaskToggleInPlace: updateSubtaskToggleInPlace,
    updateProgressCountInPlace: updateProgressCountInPlace,
    updateTaskElementInPlace: updateTaskElementInPlace,
    rebuildTaskElement: rebuildTaskElement,
    updateTaskNoteInPlace: updateTaskNoteInPlace,
    refreshDateLabel: refreshDateLabel,
    removeTaskTooltip: removeTaskTooltip
  };

})(window);
