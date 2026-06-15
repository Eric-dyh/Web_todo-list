(function(global) {
  'use strict';

  var TodoApp = global.TodoApp = global.TodoApp || {};
  var Store = TodoApp.TaskStore;
  var Utils = TodoApp.Utils;
  var FileHandler = TodoApp.FileHandler;

  function init() {
    var E = TodoApp.UI.E;

    /* ---- File operation dropdown ---- */
    function closeFileDropdown() { E.sidebarFileDropdown.classList.remove('show'); }
    function toggleFileDropdown(e) {
      e.stopPropagation();
      var isOpen = E.sidebarFileDropdown.classList.contains('show');
      closeFileDropdown();
      if (!isOpen) E.sidebarFileDropdown.classList.add('show');
    }

    if (E.sidebarFileTrigger) E.sidebarFileTrigger.addEventListener('click', toggleFileDropdown);
    E.sidebarFileActions.addEventListener('click', function(e) {
      var item = e.target.closest('.sidebar-file-menu-item');
      if (!item) return;
      closeFileDropdown();
      var action = item.dataset.action || item.textContent;
      if (action.indexOf('打开文件') !== -1) FileHandler.openFile();
      else if (action.indexOf('导入 JSON') !== -1) FileHandler.importJSON();
      else if (action.indexOf('导出 JSON') !== -1) FileHandler.exportJSON(Store.getAllTasks(), Store.getAllLists());
      else if (action.indexOf('另存为') !== -1) FileHandler.saveAsNewFile(Store.getAllTasks(), Store.getAllLists());
      else if (action.indexOf('保存') !== -1) Store.saveImmediate();
      else if (action.indexOf('清除本地缓存') !== -1) {
        TodoApp.UI.showConfirmDialog({
          title: '清除本地缓存',
          message: '确定要清除所有本地缓存数据吗？这将删除 localStorage 和 IndexedDB 中的所有数据。',
          warning: '此操作不可撤销',
          buttons: [
            { label: '取消', className: 'secondary', value: null },
            { label: '清除', className: 'primary', value: 'clear' }
          ]
        }).then(function(val) {
          if (val === 'clear') FileHandler.clearLocalCache();
        });
      }
    });
    document.addEventListener('click', closeFileDropdown);
    document.addEventListener('keydown', function(e) { if (e.key === 'Escape') closeFileDropdown(); });

    E.promptOpenBtn.addEventListener('click', function() { FileHandler.openFile(); });
    E.promptNewBtn.addEventListener('click', function() { FileHandler.saveAsNewFile(Store.getAllTasks(), Store.getAllLists()); });

    /* ---- Responsive panel toggle ---- */
    wireResponsivePanels(E);

    /* ---- Fullscreen change listener ---- */
    document.addEventListener('fullscreenchange', function() {
      if (!document.fullscreenElement) document.body.classList.remove('fullscreen');
    });

    /* ---- Init sub-modules ---- */
    TodoApp.Events.Tasks.init();
    TodoApp.Events.Tags.init();
    TodoApp.Events.Lists.init();
    TodoApp.Events.Drag.init();
    TodoApp.Events.ContextMenu.init();
    TodoApp.Events.MultiSelect.init();
    TodoApp.UI.Calendar.init();

    /* ---- Stats dashboard ---- */
    var statsBtn = document.getElementById('open-stats-btn');
    if (statsBtn) statsBtn.addEventListener('click', function() {
      TodoApp.UI.Stats.openStatsModal();
    });
  }

  function wireResponsivePanels(E) {
    var sidebar = E.sidebar;
    var rightCol = E.rightColumn;
    var sidebarToggle = E.sidebarToggle;
    var rightToggle = E.rightToggle;
    var sidebarOverlay = E.sidebarOverlay;
    var rightOverlay = E.rightOverlay;

    /* ---- Collapse state (wide screens) ---- */
    var sidebarCollapsed = false;
    var rightCollapsed = false;
    try {
      sidebarCollapsed = localStorage.getItem('sidebar-collapsed') === 'true';
      rightCollapsed = localStorage.getItem('right-collapsed') === 'true';
    } catch (e) {}

    function applyCollapseState() {
      var isWide = window.innerWidth >= 1300;
      if (isWide) {
        if (sidebarCollapsed) sidebar.classList.add('collapsed');
        else sidebar.classList.remove('collapsed');
        if (rightCollapsed) rightCol.classList.add('collapsed');
        else rightCol.classList.remove('collapsed');
      } else {
        sidebar.classList.remove('collapsed');
        rightCol.classList.remove('collapsed');
      }

      // Update toggle button position, style, and text
      if (sidebarToggle) {
        if (!isWide) {
          sidebarToggle.style.left = ''; sidebarToggle.style.right = '';
          sidebarToggle.style.top = ''; sidebarToggle.style.transform = '';
          sidebarToggle.textContent = '导航';
        } else if (sidebarCollapsed) {
          sidebarToggle.style.left = '0'; sidebarToggle.style.right = 'auto';
          sidebarToggle.style.top = '50%'; sidebarToggle.style.transform = 'translateY(-50%)';
          sidebarToggle.textContent = '导航';
        } else {
          sidebarToggle.style.left = '275px'; sidebarToggle.style.right = 'auto';
          sidebarToggle.style.top = '50%'; sidebarToggle.style.transform = 'translateY(-50%)';
          sidebarToggle.textContent = '◀';
        }
      }
      if (rightToggle) {
        if (!isWide) {
          rightToggle.style.left = ''; rightToggle.style.right = '';
          rightToggle.style.top = ''; rightToggle.style.transform = '';
          rightToggle.textContent = '日历';
        } else if (rightCollapsed) {
          rightToggle.style.right = '0'; rightToggle.style.left = 'auto';
          rightToggle.style.top = '50%'; rightToggle.style.transform = 'translateY(-50%)';
          rightToggle.textContent = '日历';
        } else {
          rightToggle.style.right = '296px'; rightToggle.style.left = 'auto';
          rightToggle.style.top = '50%'; rightToggle.style.transform = 'translateY(-50%)';
          rightToggle.textContent = '▶';
        }
      }
    }

    function toggleSidebarCollapse() {
      sidebarCollapsed = !sidebarCollapsed;
      try { localStorage.setItem('sidebar-collapsed', sidebarCollapsed); } catch (e) {}
      applyCollapseState();
    }

    function toggleRightCollapse() {
      rightCollapsed = !rightCollapsed;
      try { localStorage.setItem('right-collapsed', rightCollapsed); } catch (e) {}
      applyCollapseState();
    }

    /* ---- Responsive class (narrow mode) ---- */
    function updateResponsiveClass() {
      if (window.innerWidth < 1300) {
        document.body.classList.add('responsive-narrow');
        sidebar.classList.remove('open');
        rightCol.classList.remove('open');
        sidebarOverlay.classList.remove('show');
        rightOverlay.classList.remove('show');
      } else {
        document.body.classList.remove('responsive-narrow');
        sidebar.classList.remove('open');
        rightCol.classList.remove('open');
        sidebarOverlay.classList.remove('show');
        rightOverlay.classList.remove('show');
      }
      applyCollapseState();
    }

    /* ---- Drawer logic (narrow screens) ---- */
    function openSidebar() { sidebar.classList.add('open'); sidebarOverlay.classList.add('show'); rightCol.classList.remove('open'); rightOverlay.classList.remove('show'); }
    function closeSidebar() { sidebar.classList.remove('open'); sidebarOverlay.classList.remove('show'); }
    function openRight() { rightCol.classList.add('open'); rightOverlay.classList.add('show'); sidebar.classList.remove('open'); sidebarOverlay.classList.remove('show'); }
    function closeRight() { rightCol.classList.remove('open'); rightOverlay.classList.remove('show'); }

    /* ---- Button handlers: collapse on wide, drawer on narrow ---- */
    if (sidebarToggle) sidebarToggle.addEventListener('click', function() {
      if (window.innerWidth >= 1300) { toggleSidebarCollapse(); }
      else { if (sidebar.classList.contains('open')) closeSidebar(); else openSidebar(); }
    });
    if (rightToggle) rightToggle.addEventListener('click', function() {
      if (window.innerWidth >= 1300) { toggleRightCollapse(); }
      else { if (rightCol.classList.contains('open')) closeRight(); else openRight(); }
    });
    if (sidebarOverlay) sidebarOverlay.addEventListener('click', closeSidebar);
    if (rightOverlay) rightOverlay.addEventListener('click', closeRight);

    document.addEventListener('keydown', function(e) { if (e.key === 'Escape') { closeSidebar(); closeRight(); } });

    updateResponsiveClass();
    var resizeDebouncer = Utils.createDebouncer(100);
    window.addEventListener('resize', function() {
      resizeDebouncer(updateResponsiveClass);
    });
  }

  TodoApp.Events = TodoApp.Events || {};
  TodoApp.Events.init = init;

})(window);
