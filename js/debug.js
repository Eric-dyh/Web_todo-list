(function(global) {
  'use strict';

  var TodoApp = global.TodoApp = global.TodoApp || {};

  /**
   * debug.js — Non-intrusive debug helper.
   * Enabled when URL contains ?debug or when TodoApp.Debug.enable() is called.
   *
   * Usage in console:
   *   TodoApp.Debug.state()        — dump current filter/tab/selection state
   *   TodoApp.Debug.tasks()        — dump all tasks summary
   *   TodoApp.Debug.trace('all')   — wrap renderAll/refreshXxx with console.trace
   *   TodoApp.Debug.untrace()      — unwrap traced functions
   */

  var _enabled = false;
  var _orig = {};

  function _shouldEnable() {
    try { return global.location.search.indexOf('debug') !== -1; } catch (e) { return false; }
  }

  function enable() { _enabled = true; }
  function disable() { _enabled = false; }

  function state() {
    var S = TodoApp.TaskStore;
    return {
      currentTab: S.currentTab,
      currentFilter: S.currentFilter,
      currentDateFilter: S.currentDateFilter,
      currentListId: S.currentListId,
      selectedTaskId: S.selectedTaskId,
      editingTaskId: S.editingTaskId,
      totalTasks: S.getAllTasks().length,
      totalLists: S.getAllLists().length
    };
  }

  function tasks() {
    return TodoApp.TaskStore.getAllTasks().map(function(t) {
      return { id: t.id, text: t.text.slice(0, 40), completed: t.completed, dueDate: t.dueDate, listId: t.listId, subtaskCount: t.subtasks ? t.subtasks.length : 0 };
    });
  }

  function trace(scope) {
    var UI = TodoApp.UI;
    var fns = scope === 'all'
      ? ['renderAll', 'refreshAfterTaskChange', 'refreshAfterFilterChange', 'refreshCounts']
      : [scope];
    for (var i = 0; i < fns.length; i++) {
      var name = fns[i];
      if (!_orig[name] && UI[name]) {
        _orig[name] = UI[name];
        UI[name] = function(n) {
          return function() {
            console.log('[trace] ' + n + ' called');
            console.trace();
            return _orig[n].apply(UI, arguments);
          };
        }(name);
      }
    }
    return 'Tracing: ' + fns.join(', ');
  }

  function untrace() {
    var UI = TodoApp.UI;
    for (var name in _orig) {
      UI[name] = _orig[name];
    }
    _orig = {};
    return 'Untraced all';
  }

  TodoApp.Debug = {
    enable: enable,
    disable: disable,
    state: state,
    tasks: tasks,
    trace: trace,
    untrace: untrace
  };

  if (_shouldEnable()) enable();

})(window);
