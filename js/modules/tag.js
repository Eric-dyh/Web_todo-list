(function(global) {
  'use strict';

  var TodoApp = global.TodoApp = global.TodoApp || {};
  var Store = TodoApp.TaskStore;
  var Utils = TodoApp.Utils;
  var DOM = TodoApp.DOM;

  /* ========== Tag Rendering ========== */

  /* Incremental update: refresh only tag counts without rebuilding the tree */
  function updateTagCounts() {
    var E = DOM.E;
    if (!E.tagTree) return;
    var visibleTasks = Store.getVisibleTasksForTagTree();

    // Update total tag count in title (incomplete only)
    var totalCountEl = E.tagTotalCount;
    if (totalCountEl) totalCountEl.textContent = String(Utils.getTotalTagCount(visibleTasks, true));

    // Update each tag node count
    var nodes = E.tagTree.querySelectorAll('.tag-tree-node[data-full-path]');
    for (var i = 0; i < nodes.length; i++) {
      var fp = nodes[i].dataset.fullPath;
      var cntEl = nodes[i].querySelector('.tag-tree-count');
      if (cntEl && fp) {
        cntEl.textContent = String(Utils.countTasksForTag(fp, visibleTasks, true));
      }
    }
  }

  function updateNavActive() {
    var E = DOM.E;
    if (!E.sidebarNav) return;
    var items = E.sidebar.querySelectorAll('.sidebar-nav-item');
    for (var i = 0; i < items.length; i++) {
      var tab = items[i].dataset.tab;
      if (Store.currentListId !== null) {
        // When a list filter is active, clear all nav active states
        items[i].classList.remove('active');
      } else if (tab === 'inbox') {
        // Inbox is active only when currentListId === 'inbox'
        if (Store.currentListId === 'inbox' && Store.currentTab === 'all') items[i].classList.add('active');
        else items[i].classList.remove('active');
      } else {
        // Regular nav items are active when tab matches AND no list filter is active
        if (tab === Store.currentTab && Store.currentListId === null) items[i].classList.add('active');
        else items[i].classList.remove('active');
      }
    }
  }

  function renderSidebar() {
    var E = DOM.E;
    updateNavActive();
    E.tagTree.innerHTML = '';

    // Use visible tasks (filtered by tab/list/date, but NOT by tag)
    var visibleTasks = Store.getVisibleTasksForTagTree();

    // Update total tag count in title (incomplete only)
    var totalCountEl = E.tagTotalCount;
    if (totalCountEl) totalCountEl.textContent = String(Utils.getTotalTagCount(visibleTasks, true));

    var root = Utils.buildTagTree(visibleTasks);
    var topKeys = Object.keys(root.children).filter(function(k) { return k.indexOf('/') === -1; })
      .sort(function(a, b) {
        var countA = Utils.countTasksForTag(root.children[a].fullPath, visibleTasks, true);
        var countB = Utils.countTasksForTag(root.children[b].fullPath, visibleTasks, true);
        if (countA !== countB) return countB - countA;
        return root.children[a].name.localeCompare(root.children[b].name, 'zh');
      });

    if (topKeys.length === 0) { E.tagListEmpty.style.display = 'block'; return; }
    E.tagListEmpty.style.display = 'none';

    var frag = document.createDocumentFragment();
    for (var i = 0; i < topKeys.length; i++) {
      renderTreeNode(root.children[topKeys[i]], 0, frag, visibleTasks);
    }
    E.tagTree.appendChild(frag);
  }

  function renderTreeNode(node, depth, container, visibleTasks) {
    var hasC = Object.keys(node.children).length > 0;
    var cnt = Utils.countTasksForTag(node.fullPath, visibleTasks, true);
    var active = Store.currentFilter === node.fullPath;
    var color = Utils.getTagColor(node.fullPath, Store.tagColorMap);
    var collapsed = Store.treeCollapsed;

    var row = document.createElement('div');
    row.className = 'tag-tree-node' + (active ? ' active' : '');
    row.title = node.fullPath;
    row.dataset.fullPath = node.fullPath;

    var toggle = document.createElement('span');
    if (hasC) {
      toggle.className = 'tag-tree-toggle' + (collapsed[node.fullPath] ? ' collapsed' : '');
      toggle.textContent = '▼';
    } else {
      toggle.className = 'tag-tree-toggle placeholder';
    }
    row.appendChild(toggle);

    var label = document.createElement('span');
    label.className = 'tag-tree-label';
    label.dataset.fullPath = node.fullPath;
    var dot = document.createElement('span');
    dot.className = 'tag-tree-dot';
    dot.style.backgroundColor = color.text;
    label.appendChild(dot);
    label.appendChild(document.createTextNode(node.name));
    row.appendChild(label);

    var cntEl = document.createElement('span');
    cntEl.className = 'tag-tree-count';
    cntEl.textContent = String(cnt);
    row.appendChild(cntEl);

    container.appendChild(row);

    if (hasC) {
      var cKeys = Object.keys(node.children).sort(function(a, b) {
        var countA = Utils.countTasksForTag(node.children[a].fullPath, visibleTasks, true);
        var countB = Utils.countTasksForTag(node.children[b].fullPath, visibleTasks, true);
        if (countA !== countB) return countB - countA;
        return node.children[a].name.localeCompare(node.children[b].name, 'zh');
      });
      var wrap = document.createElement('div');
      wrap.className = 'tag-tree-children';
      if (collapsed[node.fullPath]) { wrap.classList.add('collapsed'); wrap.style.maxHeight = '0px'; }
      for (var i = 0; i < cKeys.length; i++) {
        renderTreeNode(node.children[cKeys[i]], depth + 1, wrap, visibleTasks);
      }
      container.appendChild(wrap);
    }
  }

  /* ========== Tag Events ========== */

  function init() {
    var E = TodoApp.UI.E;
    wireTagTree(E);
    wireSidebarNav(E);
    wireTagTitle(E);
  }

  function wireTagTitle(E) {
    var tagTitle = document.getElementById('tag-title');
    if (!tagTitle) return;
    tagTitle.addEventListener('click', function() {
      if (TodoApp.MultiSelect && TodoApp.MultiSelect.clearSelection) {
        TodoApp.MultiSelect.clearSelection();
      }
      Store.setFilter(null);
      Store.setListFilter(null);
      TodoApp.UI.renderAll();
    });
  }

  function wireTagTree(E) {
    var clickTimer = null;

    E.tagTree.addEventListener('click', function(e) {
      var toggle = e.target.closest('.tag-tree-toggle');
      if (toggle && !toggle.classList.contains('placeholder')) {
        e.stopPropagation();
        var row = toggle.closest('.tag-tree-node');
        var fp = row ? row.dataset.fullPath : null;
        if (fp) { Store.treeCollapsed[fp] = !Store.treeCollapsed[fp]; renderSidebar(); }
        return;
      }

      var label = e.target.closest('.tag-tree-label');
      if (label) {
        e.stopPropagation();
        var fp = label.dataset.fullPath;
        if (fp === undefined) return;
        if (clickTimer) { Utils.clearTimer(clickTimer); clickTimer = null; }
        // Toggle: clicking same tag again deselects it
        clickTimer = Utils.registerTimer(setTimeout(function() {
          if (TodoApp.MultiSelect && TodoApp.MultiSelect.clearSelection) {
            TodoApp.MultiSelect.clearSelection();
          }
          Store.setFilter(Store.currentFilter === fp ? null : fp);
          TodoApp.UI.renderAll();
          clickTimer = null;
        }, 250));
        return;
      }

      var row = e.target.closest('.tag-tree-node');
      if (row) { var rfp = row.dataset.fullPath; if (rfp) { if (TodoApp.MultiSelect && TodoApp.MultiSelect.clearSelection) { TodoApp.MultiSelect.clearSelection(); } Store.setFilter(Store.currentFilter === rfp ? null : rfp); TodoApp.UI.renderAll(); } return; }
    });

    E.tagTree.addEventListener('dblclick', function(e) {
      var label = e.target.closest('.tag-tree-label');
      if (!label) return;
      var fp = label.dataset.fullPath;
      if (fp === undefined) return;
      e.preventDefault();
      if (clickTimer) { Utils.clearTimer(clickTimer); clickTimer = null; }
      var segs = fp.split('/');
      var node = { name: segs[segs.length - 1], fullPath: fp };
      TodoApp.UI.Tasks.startTagEdit(label, node);
    });
  }

  function wireSidebarNav(E) {
    E.sidebar.addEventListener('click', function(e) {
      var navItem = e.target.closest('.sidebar-nav-item');
      if (!navItem) return;

      // Skip if click is inside list-tree (handled by list.js)
      if (e.target.closest('.list-tree')) return;

      var tab = navItem.dataset.tab;
      if (!tab) return;

      // Clear multi-select on view switch
      if (TodoApp.MultiSelect && TodoApp.MultiSelect.clearSelection) {
        TodoApp.MultiSelect.clearSelection();
      }

      if (tab === 'inbox') {
        // Inbox: filter by listId='inbox', clear tag filter, set tab to 'all'
        if (Store.currentListId === 'inbox' && Store.currentTab === 'all') return;
        Store.setTab('all');
        Store.setListFilter('inbox');
        Store.setFilter(null);
        Store.selectTask(null);
        // Sync dropdown to inbox
        if (E.taskListSelect) E.taskListSelect.value = Store.INBOX_ID;
        TodoApp.UI.renderAll();
        return;
      }

      // Regular tabs: clear list and tag filters, reset date
      if (tab === Store.currentTab && Store.currentListId === null) return;
      Store.setTab(tab);
      Store.setListFilter(null);
      Store.setFilter(null);
      Store.setDateFilter(null);
      Store.selectTask(null);
      // Reset dropdown to inbox when switching to nav views
      if (E.taskListSelect) E.taskListSelect.value = Store.INBOX_ID;
      TodoApp.UI.renderAll();
    });
  }

  /* ========== Exports ========== */

  TodoApp.UI.Tags = {
    renderSidebar: renderSidebar,
    updateNavActive: updateNavActive,
    updateTagCounts: updateTagCounts
  };

  TodoApp.Events = TodoApp.Events || {};
  TodoApp.Events.Tags = { init: init };

})(window);
