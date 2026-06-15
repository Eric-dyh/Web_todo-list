(function(global) {
  'use strict';

  var TodoApp = global.TodoApp = global.TodoApp || {};
  var Utils = TodoApp.Utils;

  var E = {};

  function initDOMCache() {
    E.taskInput        = Utils.$('#task-input');
    E.taskDate         = Utils.$('#task-date');
    E.taskListSelect   = Utils.$('#task-list-select');
    E.addBtn           = Utils.$('#add-btn');
    E.tagTree          = Utils.$('#tag-tree');
    E.tagTotalCount    = Utils.$('#tag-total-count');
    E.tagListEmpty     = Utils.$('#tag-list-empty');
    E.listTree         = Utils.$('#list-tree');
    E.addListBtn       = Utils.$('#add-list-btn');
    E.overdueList      = Utils.$('#overdue-list');
    E.overdueCount     = Utils.$('#overdue-count');
    E.overdueGroup     = Utils.$('#overdue-group');
    E.incompleteList   = Utils.$('#incomplete-list');
    E.incompleteCount  = Utils.$('#incomplete-count');
    E.incompleteGroup  = Utils.$('#incomplete-group');
    E.completeList     = Utils.$('#complete-list');
    E.completeCount    = Utils.$('#complete-count');
    E.completeGroup    = Utils.$('#complete-group');
    E.sidebarNav       = Utils.$('#sidebar-nav');
    E.clearCompletedBtn = Utils.$('#clear-completed-header-btn');
    E.postponeTodayBtn = Utils.$('#postpone-today-btn');
    E.sidebarFileActions = Utils.$('#sidebar-file-actions');
    E.sidebarFileName  = Utils.$('#sidebar-file-name');
    E.sidebarFileTrigger = Utils.$('#sidebar-file-trigger');
    E.sidebarFileDropdown = Utils.$('#sidebar-file-dropdown');
    E.sidebarSaveIndicator = Utils.$('#sidebar-save-indicator');
    E.filePromptCard   = Utils.$('#file-prompt-card');
    E.sidebarFsaWarning = Utils.$('#sidebar-fsa-warning');
    E.calTitle         = Utils.$('#cal-title');
    E.calendarGrid     = Utils.$('#calendar-grid');
    E.calClearBtn      = Utils.$('#cal-clear-btn');
    E.calTodayBtn      = Utils.$('#cal-today-btn');
    E.calPrevBtn       = Utils.$('#cal-prev');
    E.calNextBtn       = Utils.$('#cal-next');
    E.calJumpPanel     = Utils.$('#cal-jump-panel');
    E.calJumpYear      = Utils.$('#cal-jump-year');
    E.calJumpMonth     = Utils.$('#cal-jump-month');
    E.calJumpGo        = Utils.$('#cal-jump-go');
    E.toastEl          = Utils.$('#toast');
    E.promptOpenBtn    = Utils.$('#prompt-open-btn');
    E.promptNewBtn     = Utils.$('#prompt-new-btn');
    E.appContainer     = Utils.$('.app-container');
    E.sidebar          = Utils.$('.sidebar');
    E.rightColumn      = Utils.$('.right-column');
    E.sidebarToggle    = Utils.$('#sidebar-toggle');
    E.rightToggle      = Utils.$('#rightpanel-toggle');
    E.sidebarOverlay   = Utils.$('#sidebar-overlay');
    E.rightOverlay     = Utils.$('#right-overlay');
    E.bulkOpsBar       = Utils.$('#bulk-ops-bar');
    E.bulkOpsCount     = Utils.$('#bulk-ops-count');
    E.bulkMoveBtn      = Utils.$('#bulk-move-btn');
    E.bulkSetDateBtn   = Utils.$('#bulk-set-date-btn');
    E.bulkNoteBtn      = Utils.$('#bulk-note-btn');
    E.bulkTagBtn       = Utils.$('#bulk-tag-btn');
    E.bulkDeleteBtn    = Utils.$('#bulk-delete-btn');
    E.bulkCancelBtn    = Utils.$('#bulk-cancel-btn');
  }

  TodoApp.DOM = {
    init: initDOMCache,
    get E() { return E; }
  };

})(window);
