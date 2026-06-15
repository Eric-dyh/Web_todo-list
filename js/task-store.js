(function(global) {
  'use strict';

  var TodoApp = global.TodoApp = global.TodoApp || {};
  var Utils = TodoApp.Utils;
  var FileHandler = TodoApp.FileHandler;

  var DEBOUNCE_MS = 300;
  var tasks = [];
  var lists = [];
  var currentFilter = null;
  var currentDateFilter = null;
  var currentTab = 'all';
  var currentListId = null;
  var selectedTaskId = null;
  var editingTaskId = null;   // currently-being-edited task ID (replaces window.__editingTaskId)
  var tagColorMap = {};
  var treeCollapsed = {};
  var subtaskCollapsed = {};   // key: taskId, value: boolean (default undefined=expanded)

  var saveDebouncer = Utils.createDebouncer(DEBOUNCE_MS);
  var noteDebouncer = Utils.createDebouncer(DEBOUNCE_MS);

  var INBOX_ID = 'inbox';

  /* ---- Init ---- */
  function init(initialTasks, initialLists) {
    tasks = initialTasks || [];
    lists = initialLists || [];
    migrate();
    ensureInbox();
  }

  /* ---- Ensure inbox list exists ---- */
  function ensureInbox() {
    var hasInbox = false;
    for (var i = 0; i < lists.length; i++) {
      if (lists[i].id === INBOX_ID) { hasInbox = true; break; }
    }
    if (!hasInbox) {
      lists.unshift({ id: INBOX_ID, name: '收集箱', createdAt: Date.now() });
    }
  }

  /* ---- Data migration ---- */
  function migrate() {
    for (var i = 0; i < tasks.length; i++) {
      if (typeof tasks[i].note === 'undefined' || tasks[i].note === null) tasks[i].note = '';
      if (!Array.isArray(tasks[i].subtasks)) tasks[i].subtasks = [];
      if (typeof tasks[i].listId === 'undefined' || tasks[i].listId === null) tasks[i].listId = INBOX_ID;
      // Migrate subtask fields
      for (var j = 0; j < tasks[i].subtasks.length; j++) {
        var st = tasks[i].subtasks[j];
        if (typeof st.dueDate === 'undefined') st.dueDate = null;
        if (!Array.isArray(st.tags)) st.tags = [];
        if (typeof st.note === 'undefined') st.note = '';
      }
    }
  }

  /* ---- Internal save (debounced) ---- */
  function _save() {
    if (FileHandler.saveIndicatorFn) FileHandler.saveIndicatorFn('saving');
    saveDebouncer(function() {
      FileHandler.saveData(tasks, lists);
      if (TodoApp.EventBus) TodoApp.EventBus.emit('data:changed', { source: 'debounced' });
    });
  }

  function _saveNote() {
    noteDebouncer(function() {
      FileHandler.saveData(tasks, lists);
      if (TodoApp.EventBus) TodoApp.EventBus.emit('data:changed', { source: 'note' });
    });
  }

  function saveImmediate() {
    FileHandler.saveData(tasks, lists);
    if (TodoApp.EventBus) TodoApp.EventBus.emit('data:changed', { source: 'immediate' });
  }

  /* ---- Task CRUD ---- */
  function getAllTasks() { return tasks; }

  function addTask(text, dueDate, listId) {
    var t = text.trim();
    if (!t) return null;
    var task = {
      id: Utils.generateId(),
      text: t,
      completed: false,
      dueDate: dueDate || null,
      createdAt: Date.now(),
      completedAt: null,
      note: '',
      subtasks: [],
      listId: listId || INBOX_ID
    };
    tasks.push(task);
    return task;
  }

  function toggleTask(id) {
    var t = findById(id);
    if (t) {
      t.completed = !t.completed;
      t.completedAt = t.completed ? Date.now() : null;
      return true;
    }
    return false;
  }

  function deleteTask(id) {
    if (selectedTaskId === id) selectedTaskId = null;
    var idx = -1;
    for (var i = 0; i < tasks.length; i++) { if (tasks[i].id === id) { idx = i; break; } }
    if (idx !== -1) { tasks.splice(idx, 1); return true; }
    return false;
  }

  function updateTaskText(id, newText) {
    var tx = newText.trim();
    if (!tx) return false;
    var t = findById(id);
    if (t) { t.text = tx; return true; }
    return false;
  }

  function clearCompleted() {
    tasks = tasks.filter(function(t) { return !t.completed; });
  }

  function updateTaskDueDate(id, newDate) {
    var t = findById(id);
    if (t) { t.dueDate = newDate || null; return true; }
    return false;
  }

  function updateTaskListId(id, newListId) {
    var t = findById(id);
    if (t) { t.listId = newListId || INBOX_ID; return true; }
    return false;
  }

  function findById(id) {
    for (var i = 0; i < tasks.length; i++) { if (tasks[i].id === id) return tasks[i]; }
    return null;
  }

  /* ---- List CRUD ---- */
  function getAllLists() { return lists; }

  function getListById(id) {
    if (id === INBOX_ID) {
      for (var i = 0; i < lists.length; i++) { if (lists[i].id === INBOX_ID) return lists[i]; }
      return { id: INBOX_ID, name: '收集箱', createdAt: 0 };
    }
    for (var i = 0; i < lists.length; i++) { if (lists[i].id === id) return lists[i]; }
    return null;
  }

  function addList(name) {
    var n = name.trim();
    if (!n || n.length > 50) return null;
    var list = { id: Utils.generateId(), name: n, createdAt: Date.now() };
    lists.push(list);
    return list;
  }

  function renameList(id, newName) {
    if (id === INBOX_ID) return false;
    var n = newName.trim();
    if (!n || n.length > 50) return false;
    var list = getListById(id);
    if (list) { list.name = n; return true; }
    return false;
  }

  function deleteList(id, moveTasksToInbox) {
    if (id === INBOX_ID) return false;
    var idx = -1;
    for (var i = 0; i < lists.length; i++) { if (lists[i].id === id) { idx = i; break; } }
    if (idx === -1) return false;
    lists.splice(idx, 1);
    if (moveTasksToInbox) {
      for (var j = 0; j < tasks.length; j++) {
        if (tasks[j].listId === id) tasks[j].listId = INBOX_ID;
      }
    } else {
      tasks = tasks.filter(function(t) { return t.listId !== id; });
    }
    if (currentListId === id) currentListId = null;
    return true;
  }

  function getListStats(listId) {
    var total = 0, incomplete = 0;
    for (var i = 0; i < tasks.length; i++) {
      if (tasks[i].listId === listId) {
        total++;
        if (!tasks[i].completed) incomplete++;
      }
    }
    return { total: total, incomplete: incomplete };
  }

  /* ---- Subtask CRUD ---- */
  function findSubtask(taskId, subtaskId) {
    var t = findById(taskId);
    if (!t || !Array.isArray(t.subtasks)) return null;
    for (var i = 0; i < t.subtasks.length; i++) {
      if (t.subtasks[i].id === subtaskId) return t.subtasks[i];
    }
    return null;
  }

  function addSubtask(taskId, text) {
    var tx = text.trim();
    if (!tx) return null;
    var t = findById(taskId);
    if (!t) return null;
    if (!Array.isArray(t.subtasks)) t.subtasks = [];
    var tags = Utils.extractTags(tx);
    var st = {
      id: Utils.generateId(),
      text: tx,
      completed: false,
      createdAt: Date.now(),
      dueDate: null,
      tags: tags,
      note: ''
    };
    t.subtasks.push(st);
    _save();
    return st;
  }

  function toggleSubtask(taskId, subtaskId) {
    var st = findSubtask(taskId, subtaskId);
    if (st) { st.completed = !st.completed; return true; }
    return false;
  }

  function deleteSubtask(taskId, subtaskId) {
    var t = findById(taskId);
    if (!t || !Array.isArray(t.subtasks)) return false;
    for (var i = 0; i < t.subtasks.length; i++) {
      if (t.subtasks[i].id === subtaskId) { t.subtasks.splice(i, 1); return true; }
    }
    return false;
  }

  function updateSubtaskText(taskId, subtaskId, newText) {
    var tx = newText.trim();
    if (!tx) return false;
    var st = findSubtask(taskId, subtaskId);
    if (st) { st.text = tx; return true; }
    return false;
  }

  function updateSubtaskDueDate(taskId, subtaskId, newDate) {
    var st = findSubtask(taskId, subtaskId);
    if (st) { st.dueDate = newDate || null; return true; }
    return false;
  }

  function getSubtaskProgress(taskId) {
    var t = findById(taskId);
    if (!t || !Array.isArray(t.subtasks) || t.subtasks.length === 0) return { total: 0, done: 0 };
    var total = t.subtasks.length, done = 0;
    for (var i = 0; i < total; i++) { if (t.subtasks[i].completed) done++; }
    return { total: total, done: done };
  }

  /* ---- Tag rename/delete (simplified single-pass regex) ---- */
  function renameTag(oldFullPath, newName) {
    newName = (newName || '').trim();
    var esc = Utils.escapeRegex(oldFullPath);
    if (newName === '') {
      var deleteRegex = new RegExp('#' + esc + '(?:\\/[^\\s#]+)*(?=\\s|#|$)', 'g');
      for (var i = 0; i < tasks.length; i++) {
        tasks[i].text = tasks[i].text.replace(deleteRegex, '').replace(/\s{2,}/g, ' ').trim();
      }
    } else {
      var segments = oldFullPath.split('/');
      segments[segments.length - 1] = newName;
      var newFullPath = segments.join('/');
      var renameRegex = new RegExp('#' + esc + '((?:\\/[^\\s#]+)*)(?=\\s|#|$)', 'g');
      for (var i = 0; i < tasks.length; i++) {
        tasks[i].text = tasks[i].text.replace(renameRegex, '#' + newFullPath + '$1');
      }
    }
    tagColorMap = {};
  }

  /* ---- Filter / selection ---- */
  function setFilter(tn) { currentFilter = tn; }
  function setTab(tab) { currentTab = tab; }
  function setDateFilter(ds) { currentDateFilter = ds; }
  function setListFilter(lid) { currentListId = lid; }
  function selectTask(id) { selectedTaskId = (selectedTaskId === id) ? null : id; }

  /* ---- Sorting ---- */
  function sortOverdue(list) {
    return list.slice().sort(function(a, b) {
      if (a.dueDate !== b.dueDate) return a.dueDate.localeCompare(b.dueDate);
      return a.createdAt - b.createdAt;
    });
  }

  function sortIncomplete(list) {
    return list.slice().sort(function(a, b) {
      if (a.dueDate === null && b.dueDate === null) return a.createdAt - b.createdAt;
      if (a.dueDate === null) return -1;
      if (b.dueDate === null) return 1;
      if (a.dueDate !== b.dueDate) return a.dueDate.localeCompare(b.dueDate);
      return a.createdAt - b.createdAt;
    });
  }

  function sortComplete(list) {
    return list.slice().sort(function(a, b) { return (b.completedAt || 0) - (a.completedAt || 0); });
  }

  /* ---- Shared filter builders (used by getFilteredTasks + getVisibleTasksForTagTree) ---- */

  function _buildListFilter() {
    return currentListId
      ? function(t) { return t.listId === currentListId; }
      : function() { return true; };
  }

  function _buildDateFilter() {
    return currentDateFilter
      ? function(t) { return t.dueDate === currentDateFilter; }
      : function() { return true; };
  }

  function _buildTabFilter(todayStr, weekEnd) {
    if (currentTab === 'today') {
      return function(t) { return t.dueDate === todayStr || t.dueDate === null || (t.dueDate !== null && t.dueDate < todayStr); };
    } else if (currentTab === 'week') {
      return function(t) { return (t.dueDate !== null && t.dueDate >= todayStr && t.dueDate <= weekEnd) || t.dueDate === null || (t.dueDate !== null && t.dueDate < todayStr); };
    } else if (currentTab === 'completed') {
      return function(t) { return t.completed; };
    }
    return function() { return true; };
  }

  function _getTodayAndWeekEnd() {
    var todayStr = Utils.getTodayStr();
    var wd = new Date(); wd.setDate(wd.getDate() + 7);
    var weekEnd = wd.getFullYear() + '-' + String(wd.getMonth() + 1).padStart(2, '0') + '-' + String(wd.getDate()).padStart(2, '0');
    return { todayStr: todayStr, weekEnd: weekEnd };
  }

  /* ---- Visible tasks for tag tree (tab + list + date filters, NO tag filter) ---- */
  function getVisibleTasksForTagTree() {
    var tw = _getTodayAndWeekEnd();
    var listFn = _buildListFilter();
    var dateFn = _buildDateFilter();
    var tabFn = _buildTabFilter(tw.todayStr, tw.weekEnd);
    return tasks.filter(function(t) { return listFn(t) && dateFn(t) && tabFn(t); });
  }

  /* ---- Computed: filtered task groups ---- */
  function getFilteredTasks() {
    var tw = _getTodayAndWeekEnd();
    var todayStr = tw.todayStr;

    var listFn = _buildListFilter();

    var allIncomplete = tasks.filter(function(t) { return !t.completed && listFn(t); });
    var overdue = allIncomplete.filter(function(t) { return t.dueDate !== null && t.dueDate < todayStr; });
    var incomplete = allIncomplete.filter(function(t) { return t.dueDate === null || t.dueDate >= todayStr; });
    var complete = tasks.filter(function(t) { return t.completed && listFn(t); });

    // Tag filter (unique to getFilteredTasks — not shared with getVisibleTasksForTagTree)
    var tagFn = currentFilter
      ? function(t) {
          var tt = Utils.extractTags(t.text);
          for (var i = 0; i < tt.length; i++) {
            if (tt[i] === currentFilter || tt[i].indexOf(currentFilter + '/') === 0) return true;
          }
          return false;
        }
      : function() { return true; };

    var dateFn = _buildDateFilter();
    var tabFn = _buildTabFilter(todayStr, tw.weekEnd);

    var combined = function(t) { return tabFn(t) && tagFn(t) && dateFn(t); };

    if (currentTab === 'completed') {
      return {
        showOverdue: false,
        showIncomplete: false,
        showComplete: true,
        overdueTasks: [],
        incompleteTasks: [],
        completeTasks: complete.filter(combined)
      };
    }

    // all / today / week — unified layout: overdue + incomplete
    var fo = overdue.filter(combined);
    var fi = incomplete.filter(combined);
    return {
      showOverdue: fo.length > 0,
      showIncomplete: true,
      showComplete: false,
      overdueTasks: sortOverdue(fo),
      incompleteTasks: sortIncomplete(fi),
      completeTasks: []
    };
  }

  TodoApp.TaskStore = {
    INBOX_ID: INBOX_ID,
    get tasks() { return tasks; },
    get lists() { return lists; },
    get currentFilter() { return currentFilter; },
    get currentTab() { return currentTab; },
    get currentDateFilter() { return currentDateFilter; },
    get currentListId() { return currentListId; },
    get selectedTaskId() { return selectedTaskId; },
    get editingTaskId() { return editingTaskId; },
    set editingTaskId(v) { editingTaskId = v; },
    get tagColorMap() { return tagColorMap; },
    get treeCollapsed() { return treeCollapsed; },
    get subtaskCollapsed() { return subtaskCollapsed; },
    init: init,
    getAllTasks: getAllTasks,
    addTask: addTask,
    toggleTask: toggleTask,
    deleteTask: deleteTask,
    updateTaskText: updateTaskText,
    updateTaskDueDate: updateTaskDueDate,
    updateTaskListId: updateTaskListId,
    clearCompleted: clearCompleted,
    findById: findById,
    renameTag: renameTag,
    setFilter: setFilter,
    setTab: setTab,
    setDateFilter: setDateFilter,
    setListFilter: setListFilter,
    selectTask: selectTask,
    getFilteredTasks: getFilteredTasks,
    getVisibleTasksForTagTree: getVisibleTasksForTagTree,
    sortOverdue: sortOverdue,
    sortIncomplete: sortIncomplete,
    sortComplete: sortComplete,
    _save: _save,
    _saveNote: _saveNote,
    saveImmediate: saveImmediate,
    findSubtask: findSubtask,
    addSubtask: addSubtask,
    toggleSubtask: toggleSubtask,
    deleteSubtask: deleteSubtask,
    updateSubtaskText: updateSubtaskText,
    updateSubtaskDueDate: updateSubtaskDueDate,
    getSubtaskProgress: getSubtaskProgress,
    getAllLists: getAllLists,
    getListById: getListById,
    addList: addList,
    renameList: renameList,
    deleteList: deleteList,
    getListStats: getListStats
  };

})(window);
