(function(global) {
  'use strict';

  var TodoApp = global.TodoApp = global.TodoApp || {};
  var Store = TodoApp.TaskStore;
  var Utils = TodoApp.Utils;
  var DOM = TodoApp.DOM;

  var calendarYear, calendarMonth, calendarSelectedDate = null;

  function initCalendar() {
    var E = DOM.E;
    var today = new Date();
    calendarYear = today.getFullYear();
    calendarMonth = today.getMonth();
    E.calPrevBtn.textContent = '◀';
    E.calNextBtn.textContent = '▶';
  }

  /* ---- Shared: build date→stats map from task list ---- */
  function _buildDateMap(taskList, todayStr) {
    var map = {};
    for (var i = 0; i < taskList.length; i++) {
      var t = taskList[i];
      if (!t.dueDate) continue;
      if (!map[t.dueDate]) map[t.dueDate] = { total: 0, incomplete: 0, overdue: false };
      map[t.dueDate].total++;
      if (!t.completed) {
        map[t.dueDate].incomplete++;
        if (t.dueDate < todayStr) map[t.dueDate].overdue = true;
      }
    }
    return map;
  }

  function renderCalendar() {
    var E = DOM.E;
    var todayStr = Utils.getTodayStr();
    var dateMap = _buildDateMap(Store.tasks, todayStr);

    E.calTitle.textContent = calendarYear + '年' + (calendarMonth + 1) + '月';
    var fd = new Date(calendarYear, calendarMonth, 1).getDay();
    var dim = new Date(calendarYear, calendarMonth + 1, 0).getDate();
    E.calendarGrid.innerHTML = '';

    for (var d = 0; d < fd; d++) {
      var ec = document.createElement('div');
      ec.className = 'cal-day cal-day-empty';
      E.calendarGrid.appendChild(ec);
    }

    for (var day = 1; day <= dim; day++) {
      var ds = calendarYear + '-' + String(calendarMonth + 1).padStart(2, '0') + '-' + String(day).padStart(2, '0');
      var cell = document.createElement('div');
      cell.className = 'cal-day';
      cell.dataset.date = ds;
      if (ds === calendarSelectedDate) cell.classList.add('selected');
      if (ds === todayStr) cell.classList.add('today');
      var dn = document.createElement('span');
      dn.className = 'cal-day-num';
      dn.textContent = String(day);
      cell.appendChild(dn);
      var info = dateMap[ds];
      if (info && info.total > 0) {
        var dot = document.createElement('span');
        dot.className = 'cal-dot';
        if (info.overdue) dot.style.backgroundColor = '#f97316';
        else if (info.incomplete > 0) dot.style.backgroundColor = '#94a3b8';
        else dot.style.backgroundColor = '#10b981';
        cell.appendChild(dot);
      }
      E.calendarGrid.appendChild(cell);
    }

    E.calClearBtn.style.display = calendarSelectedDate ? 'block' : 'none';
  }

  /* Incremental update: refresh only the dot indicators on existing day cells */
  function updateCalendarDots() {
    var E = DOM.E;
    var dateMap = _buildDateMap(Store.tasks, Utils.getTodayStr());
    // Update each existing day cell
    var cells = E.calendarGrid.querySelectorAll('.cal-day[data-date]');
    for (var j = 0; j < cells.length; j++) {
      var cell = cells[j];
      var ds = cell.dataset.date;
      var existingDot = cell.querySelector('.cal-dot');
      var info = dateMap[ds];
      if (info && info.total > 0) {
        var dot = existingDot || document.createElement('span');
        dot.className = 'cal-dot';
        if (info.overdue) dot.style.backgroundColor = '#f97316';
        else if (info.incomplete > 0) dot.style.backgroundColor = '#94a3b8';
        else dot.style.backgroundColor = '#10b981';
        if (!existingDot) cell.appendChild(dot);
      } else {
        if (existingDot) existingDot.remove();
      }
    }
  }

  function changeMonth(d) {
    calendarMonth += d;
    if (calendarMonth < 0) { calendarMonth = 11; calendarYear--; }
    if (calendarMonth > 11) { calendarMonth = 0; calendarYear++; }
    renderCalendar();
    closeJumpPanel();
  }

  function selectDate(ds) {
    if (calendarSelectedDate === ds) { calendarSelectedDate = null; Store.setDateFilter(null); }
    else { calendarSelectedDate = ds; Store.setDateFilter(ds); }
    if (TodoApp.MultiSelect && TodoApp.MultiSelect.clearSelection) {
      TodoApp.MultiSelect.clearSelection();
    }
    TodoApp.UI.refreshAfterFilterChange();
    renderCalendar();
  }

  function clearDateFilter() {
    calendarSelectedDate = null;
    Store.setDateFilter(null);
    // Preserve current tab, list filter, and tag filter — only clear date
    TodoApp.UI.refreshAfterFilterChange();
    renderCalendar();
  }

  function goToToday() {
    var today = new Date();
    calendarYear = today.getFullYear();
    calendarMonth = today.getMonth();
    var todayStr = Utils.getTodayStr();
    calendarSelectedDate = todayStr;
    Store.setDateFilter(todayStr);
    // Clear multi-select on view switch
    if (TodoApp.MultiSelect && TodoApp.MultiSelect.clearSelection) {
      TodoApp.MultiSelect.clearSelection();
    }
    // Switch nav to "today" view and clear other filters
    Store.setTab('today');
    Store.setListFilter(null);
    Store.setFilter(null);
    TodoApp.UI.renderAll();
    closeJumpPanel();
  }

  function openJumpPanel() {
    var E = DOM.E;
    if (E.calJumpPanel.classList.contains('show')) { closeJumpPanel(); return; }
    var y = calendarYear, m = calendarMonth;
    E.calJumpYear.innerHTML = '';
    for (var i = 1900; i <= 2100; i++) {
      var o = document.createElement('option'); o.value = i; o.textContent = i + '年'; if (i === y) o.selected = true;
      E.calJumpYear.appendChild(o);
    }
    E.calJumpMonth.innerHTML = '';
    for (var j = 0; j < 12; j++) {
      var o2 = document.createElement('option'); o2.value = j; o2.textContent = (j + 1) + '月'; if (j === m) o2.selected = true;
      E.calJumpMonth.appendChild(o2);
    }
    E.calJumpPanel.classList.add('show');
  }

  function closeJumpPanel() { DOM.E.calJumpPanel.classList.remove('show'); }

  function doJump() {
    calendarYear = parseInt(DOM.E.calJumpYear.value, 10);
    calendarMonth = parseInt(DOM.E.calJumpMonth.value, 10);
    renderCalendar();
    closeJumpPanel();
  }

  /* ---- Wire calendar events (self-contained) ---- */
  function init() {
    var E = DOM.E;
    E.calPrevBtn.addEventListener('click', function() { changeMonth(-1); });
    E.calNextBtn.addEventListener('click', function() { changeMonth(1); });
    E.calClearBtn.addEventListener('click', clearDateFilter);
    E.calTodayBtn.addEventListener('click', goToToday);
    E.calTitle.addEventListener('click', function(e) { e.stopPropagation(); openJumpPanel(); });
    E.calJumpGo.addEventListener('click', doJump);

    E.calendarGrid.addEventListener('click', function(e) {
      var cell = e.target.closest('.cal-day');
      if (!cell || cell.classList.contains('cal-day-empty')) return;
      selectDate(cell.dataset.date);
    });

    document.addEventListener('click', function(e) {
      if (!e.target.closest('#calendar-card')) closeJumpPanel();
    });
  }

  var CalendarModule = {
    init: init,
    initCalendar: initCalendar,
    renderCalendar: renderCalendar,
    updateCalendarDots: updateCalendarDots,
    changeMonth: changeMonth,
    selectDate: selectDate,
    clearDateFilter: clearDateFilter,
    goToToday: goToToday,
    openJumpPanel: openJumpPanel,
    closeJumpPanel: closeJumpPanel,
    doJump: doJump,
    getCalendarSelectedDate: function() { return calendarSelectedDate; }
  };

  TodoApp.UI.Calendar = CalendarModule;
  TodoApp.Events = TodoApp.Events || {};
  TodoApp.Events.Calendar = CalendarModule;

})(window);
