(function(global) {
  'use strict';

  var TodoApp = global.TodoApp = global.TodoApp || {};
  var Store = TodoApp.TaskStore;
  var Utils = TodoApp.Utils;

  // Chart instances for cleanup
  var charts = [];
  var overlayEl = null;
  // Current state
  var currentRange = '30days';
  var currentHeatmapYear = new Date().getFullYear();

  /* ===== Date Helpers ===== */

  function formatDate(date) {
    var y = date.getFullYear();
    var m = date.getMonth() + 1;
    var d = date.getDate();
    return y + '-' + (m < 10 ? '0' + m : m) + '-' + (d < 10 ? '0' + d : d);
  }

  function getRangeStart(range) {
    var now = new Date();
    now.setHours(0, 0, 0, 0);
    if (range === '7days') {
      var s = new Date(now); s.setDate(now.getDate() - 6); return s;
    }
    if (range === 'month') return new Date(now.getFullYear(), now.getMonth(), 1);
    if (range === 'year') return new Date(now.getFullYear(), 0, 1);
    // default 30days
    var s30 = new Date(now); s30.setDate(now.getDate() - 29); return s30;
  }

  function getRangeDays(range) {
    if (range === '7days') return 7;
    if (range === 'month') {
      var now = new Date();
      return now.getDate();
    }
    if (range === 'year') {
      var nowY = new Date();
      var start = new Date(nowY.getFullYear(), 0, 1);
      return Math.floor((nowY - start) / 86400000) + 1;
    }
    return 30;
  }

  function getRangeLabel(range) {
    if (range === '7days') return '最近 7 天';
    if (range === 'month') return '本月';
    if (range === 'year') return '本年';
    return '最近 30 天';
  }

  function inRange(ts, rangeStart, rangeEnd) {
    if (!ts) return false;
    var d = new Date(ts);
    d.setHours(0, 0, 0, 0);
    return d >= rangeStart && d <= rangeEnd;
  }

  /* ===== Data Aggregation ===== */

  function getStatsData(range) {
    var tasks = Store.getAllTasks();
    var today = new Date();
    today.setHours(0, 0, 0, 0);
    var rangeStart = getRangeStart(range);
    var days = getRangeDays(range);

    // 1. Line chart: daily completion count within range
    var lineLabels = [];
    var lineData = [];
    var countByDate = {};
    for (var i = days - 1; i >= 0; i--) {
      var d = new Date(today);
      d.setDate(today.getDate() - i);
      var ds = formatDate(d);
      lineLabels.push(ds);
      countByDate[ds] = 0;
    }
    tasks.forEach(function(t) {
      if (t.completed && t.completedAt && inRange(t.completedAt, rangeStart, today)) {
        var key = formatDate(new Date(t.completedAt));
        if (countByDate[key] !== undefined) countByDate[key]++;
      }
    });
    lineData = lineLabels.map(function(d) { return countByDate[d]; });

    // 2. Pie: completed task tag distribution within range
    var completedTagsCount = {};
    tasks.forEach(function(t) {
      if (t.completed && inRange(t.completedAt, rangeStart, today)) {
        Utils.extractTags(t.text).forEach(function(tag) {
          completedTagsCount[tag] = (completedTagsCount[tag] || 0) + 1;
        });
      }
    });
    var pieData = processTopTags(completedTagsCount, 8);

    // 3. Bar: incomplete task tag distribution (created within range)
    var incompleteTagsCount = {};
    tasks.forEach(function(t) {
      if (!t.completed && inRange(t.createdAt, rangeStart, today)) {
        Utils.extractTags(t.text).forEach(function(tag) {
          incompleteTagsCount[tag] = (incompleteTagsCount[tag] || 0) + 1;
        });
      }
    });
    var barData = processTopTags(incompleteTagsCount, 8);

    // 4. Heatmap: selected year
    var hmYear = currentHeatmapYear;
    var hmStart = new Date(hmYear, 0, 1);
    var hmEnd = new Date(hmYear, 11, 31);
    if (hmEnd > today) hmEnd = today;
    var heatmapData = {};
    tasks.forEach(function(t) {
      if (t.completed && t.completedAt) {
        var cd = new Date(t.completedAt);
        cd.setHours(0, 0, 0, 0);
        if (cd >= hmStart && cd <= hmEnd) {
          var key = formatDate(cd);
          heatmapData[key] = (heatmapData[key] || 0) + 1;
        }
      }
    });

    // 5. Summary (always full scope)
    var totalTasks = tasks.length;
    var completedTasks = 0;
    tasks.forEach(function(t) { if (t.completed) completedTasks++; });
    var streak = calcStreak(tasks, today);

    return {
      lineLabels: lineLabels,
      lineData: lineData,
      pieData: pieData,
      barData: barData,
      heatmapData: heatmapData,
      heatmapStart: hmStart,
      heatmapEnd: hmEnd,
      summary: {
        total: totalTasks,
        completed: completedTasks,
        incomplete: totalTasks - completedTasks,
        streak: streak
      }
    };
  }

  function processTopTags(countObj, topN) {
    var entries = [];
    for (var tag in countObj) {
      if (countObj.hasOwnProperty(tag)) {
        entries.push({ tag: tag, count: countObj[tag] });
      }
    }
    entries.sort(function(a, b) { return b.count - a.count; });

    var top = entries.slice(0, topN);
    var otherCount = 0;
    for (var i = topN; i < entries.length; i++) {
      otherCount += entries[i].count;
    }

    var labels = top.map(function(e) { return '#' + e.tag; });
    var data = top.map(function(e) { return e.count; });
    var paths = top.map(function(e) { return e.tag; });

    if (otherCount > 0) {
      labels.push('其他');
      data.push(otherCount);
      paths.push(null); // "other" has no single tag path
    }
    if (labels.length === 0) {
      labels = ['暂无数据'];
      data = [0];
      paths = [null];
    }
    return { labels: labels, data: data, paths: paths };
  }

  function calcStreak(tasks, today) {
    var completedDates = {};
    tasks.forEach(function(t) {
      if (t.completed && t.completedAt) {
        completedDates[formatDate(new Date(t.completedAt))] = true;
      }
    });
    var streak = 0;
    var d = new Date(today);
    while (completedDates[formatDate(d)]) {
      streak++;
      d.setDate(d.getDate() - 1);
    }
    return streak;
  }

  /* ===== Available heatmap years ===== */

  function getAvailableYears() {
    var tasks = Store.getAllTasks();
    var years = {};
    tasks.forEach(function(t) {
      if (t.completed && t.completedAt) {
        years[new Date(t.completedAt).getFullYear()] = true;
      }
    });
    years[new Date().getFullYear()] = true;
    return Object.keys(years).map(Number).sort(function(a, b) { return b - a; });
  }

  /* ===== Color Palette ===== */

  var CHART_COLORS = [
    '#3b82f6', '#10b981', '#f59e0b', '#ef4444', '#8b5cf6',
    '#ec4899', '#06b6d4', '#f97316', '#6366f1', '#14b8a6',
    '#84cc16', '#e11d48'
  ];

  /* ===== Destroy helpers ===== */

  function destroyCharts() {
    charts.forEach(function(c) { c.destroy(); });
    charts = [];
  }

  /* ===== Redraw charts (date range change) ===== */

  function refreshCharts() {
    var data = getStatsData(currentRange);

    // Update summary
    var vals = overlayEl.querySelectorAll('.stats-summary-value');
    if (vals.length >= 4) {
      vals[0].textContent = data.summary.total;
      vals[1].textContent = data.summary.completed;
      vals[2].textContent = data.summary.incomplete;
      vals[3].textContent = data.summary.streak;
    }

    // Update line section subtitle
    var lineSection = overlayEl.querySelector('#stats-line-canvas');
    if (lineSection) {
      var sub = lineSection.closest('.stats-chart-section').querySelector('.stats-section-subtitle');
      if (sub) sub.textContent = getRangeLabel(currentRange) + '每日完成任务数';
    }

    // Destroy and redraw
    destroyCharts();
    requestAnimationFrame(function() {
      drawLineChart('stats-line-canvas', data.lineLabels, data.lineData);
      drawPieChart('stats-pie-canvas', data.pieData);
      drawBarChart('stats-bar-canvas', data.barData);
      drawHeatmap('stats-heatmap-grid', data.heatmapData, data.heatmapStart, data.heatmapEnd);
    });
  }

  /* ===== Modal Creation ===== */

  function openStatsModal() {
    if (overlayEl) return;
    currentRange = '30days';
    currentHeatmapYear = new Date().getFullYear();
    var data = getStatsData(currentRange);

    // Build DOM
    overlayEl = document.createElement('div');
    overlayEl.className = 'note-modal-overlay stats-overlay';

    var modal = document.createElement('div');
    modal.className = 'stats-modal';

    // Header
    var header = document.createElement('div');
    header.className = 'stats-modal-header';
    var title = document.createElement('div');
    title.className = 'stats-modal-title';
    title.textContent = '📊 数据复盘统计';
    var closeBtn = document.createElement('button');
    closeBtn.className = 'stats-close-btn';
    closeBtn.innerHTML = '&times;';
    closeBtn.addEventListener('click', closeStatsModal);
    header.appendChild(title);
    header.appendChild(closeBtn);

    // Date range buttons
    var rangeBar = document.createElement('div');
    rangeBar.className = 'stats-date-range';
    var ranges = [
      { key: '7days', label: '最近 7 天' },
      { key: '30days', label: '最近 30 天' },
      { key: 'month', label: '本月' },
      { key: 'year', label: '本年' }
    ];
    ranges.forEach(function(r) {
      var btn = document.createElement('button');
      btn.className = 'stats-range-btn' + (r.key === currentRange ? ' active' : '');
      btn.textContent = r.label;
      btn.dataset.range = r.key;
      btn.addEventListener('click', function() {
        currentRange = r.key;
        rangeBar.querySelectorAll('.stats-range-btn').forEach(function(b) {
          b.classList.toggle('active', b.dataset.range === currentRange);
        });
        refreshCharts();
      });
      rangeBar.appendChild(btn);
    });

    // Summary bar
    var summary = document.createElement('div');
    summary.className = 'stats-summary';
    summary.innerHTML =
      '<div class="stats-summary-item"><span class="stats-summary-value">' + data.summary.total + '</span><span class="stats-summary-label">总任务</span></div>' +
      '<div class="stats-summary-item"><span class="stats-summary-value">' + data.summary.completed + '</span><span class="stats-summary-label">已完成</span></div>' +
      '<div class="stats-summary-item"><span class="stats-summary-value">' + data.summary.incomplete + '</span><span class="stats-summary-label">未完成</span></div>' +
      '<div class="stats-summary-item"><span class="stats-summary-value">' + data.summary.streak + '</span><span class="stats-summary-label">连续完成(天)</span></div>';

    // Scrollable body
    var body = document.createElement('div');
    body.className = 'stats-modal-body';

    // Row 1: Line chart
    var row1 = document.createElement('div');
    row1.className = 'stats-chart-row';
    var lineSection = createChartSection('整体产出趋势', getRangeLabel(currentRange) + '每日完成任务数', 'stats-line-canvas');
    row1.appendChild(lineSection);

    // Row 2: Pie + Bar
    var row2 = document.createElement('div');
    row2.className = 'stats-chart-row stats-chart-row-split';
    var pieSection = createChartSection('时间投入结构', '已完成任务标签占比（点击图例筛选）', 'stats-pie-canvas');
    var barSection = createChartSection('拖延与堆积分析', '未完成任务标签分布（点击图例筛选）', 'stats-bar-canvas');
    row2.appendChild(pieSection);
    row2.appendChild(barSection);

    // Row 3: Heatmap with year selector
    var row3 = document.createElement('div');
    row3.className = 'stats-chart-row';
    var heatmapSection = document.createElement('div');
    heatmapSection.className = 'stats-chart-section';
    var hmHeader = document.createElement('div');
    hmHeader.className = 'stats-section-header';
    var hmLeft = document.createElement('div');
    var hmTitle = document.createElement('div');
    hmTitle.className = 'stats-section-title';
    hmTitle.textContent = '习惯热力图';
    var hmSub = document.createElement('div');
    hmSub.className = 'stats-section-subtitle';
    hmSub.textContent = '每日完成任务数';
    hmLeft.appendChild(hmTitle);
    hmLeft.appendChild(hmSub);
    var hmYearSelect = document.createElement('select');
    hmYearSelect.className = 'stats-year-select';
    hmYearSelect.id = 'heatmap-year';
    getAvailableYears().forEach(function(y) {
      var opt = document.createElement('option');
      opt.value = y;
      opt.textContent = y + '年';
      hmYearSelect.appendChild(opt);
    });
    hmYearSelect.value = currentHeatmapYear;
    hmYearSelect.addEventListener('change', function() {
      currentHeatmapYear = parseInt(hmYearSelect.value, 10);
      var tasks = Store.getAllTasks();
      var hmStart = new Date(currentHeatmapYear, 0, 1);
      var hmEnd = new Date(currentHeatmapYear, 11, 31);
      var today = new Date(); today.setHours(0, 0, 0, 0);
      if (hmEnd > today) hmEnd = today;
      var hmData = {};
      tasks.forEach(function(t) {
        if (t.completed && t.completedAt) {
          var cd = new Date(t.completedAt); cd.setHours(0, 0, 0, 0);
          if (cd >= hmStart && cd <= hmEnd) {
            var key = formatDate(cd);
            hmData[key] = (hmData[key] || 0) + 1;
          }
        }
      });
      drawHeatmap('stats-heatmap-grid', hmData, hmStart, hmEnd);
    });
    hmHeader.appendChild(hmLeft);
    hmHeader.appendChild(hmYearSelect);
    var hmContainer = document.createElement('div');
    hmContainer.className = 'stats-heatmap-wrap';
    var hmGrid = document.createElement('div');
    hmGrid.className = 'stats-heatmap';
    hmGrid.id = 'stats-heatmap-grid';
    hmContainer.appendChild(hmGrid);
    heatmapSection.appendChild(hmHeader);
    heatmapSection.appendChild(hmContainer);
    row3.appendChild(heatmapSection);

    body.appendChild(row1);
    body.appendChild(row2);
    body.appendChild(row3);

    modal.appendChild(header);
    modal.appendChild(rangeBar);
    modal.appendChild(summary);
    modal.appendChild(body);
    overlayEl.appendChild(modal);
    document.body.appendChild(overlayEl);

    // Close listeners
    overlayEl.addEventListener('click', function(e) {
      if (e.target === overlayEl) closeStatsModal();
    });
    document.addEventListener('keydown', statsKeyHandler);

    // Draw charts
    requestAnimationFrame(function() {
      drawLineChart('stats-line-canvas', data.lineLabels, data.lineData);
      drawPieChart('stats-pie-canvas', data.pieData);
      drawBarChart('stats-bar-canvas', data.barData);
      drawHeatmap('stats-heatmap-grid', data.heatmapData, data.heatmapStart, data.heatmapEnd);
    });
  }

  function closeStatsModal() {
    if (!overlayEl) return;
    document.removeEventListener('keydown', statsKeyHandler);
    destroyCharts();
    overlayEl.remove();
    overlayEl = null;
  }

  function statsKeyHandler(e) {
    if (e.key === 'Escape') closeStatsModal();
  }

  /* ===== DOM Helpers ===== */

  function createChartSection(title, subtitle, canvasId) {
    var section = document.createElement('div');
    section.className = 'stats-chart-section';
    var t = document.createElement('div');
    t.className = 'stats-section-title';
    t.textContent = title;
    var s = document.createElement('div');
    s.className = 'stats-section-subtitle';
    s.textContent = subtitle;
    var canvasWrap = document.createElement('div');
    canvasWrap.className = 'stats-canvas-wrap';
    var canvas = document.createElement('canvas');
    canvas.id = canvasId;
    canvasWrap.appendChild(canvas);
    section.appendChild(t);
    section.appendChild(s);
    section.appendChild(canvasWrap);
    return section;
  }

  /* ===== Legend click → tag filter ===== */

  function legendClickFilter(legendItem, tagPaths) {
    var idx = legendItem.index;
    var path = tagPaths[idx];
    if (!path) return; // "other" or "暂无数据"
    Store.setFilter(path);
    Store.setTab('all');
    closeStatsModal();
    TodoApp.UI.renderAll();
  }

  /* ===== Chart Drawing ===== */

  function safeData(arr) {
    if (!arr || !arr.length) return [0];
    return arr.map(function(v) { return (typeof v === 'number' && isFinite(v)) ? v : 0; });
  }

  function drawLineChart(canvasId, labels, data) {
    var ctx = document.getElementById(canvasId);
    if (!ctx || typeof Chart === 'undefined') return;
    var shortLabels = labels.map(function(l) { return l.slice(5); });
    var chart = new Chart(ctx, {
      type: 'line',
      data: {
        labels: shortLabels,
        datasets: [{
          label: '完成数',
          data: safeData(data),
          borderColor: '#3b82f6',
          backgroundColor: 'rgba(59,130,246,0.1)',
          fill: true,
          tension: 0.3,
          pointRadius: 3,
          pointHoverRadius: 6,
          pointBackgroundColor: '#3b82f6',
          borderWidth: 2
        }]
      },
      options: {
        responsive: true,
        maintainAspectRatio: true,
        aspectRatio: 2.5,
        plugins: {
          legend: { display: false },
          tooltip: {
            callbacks: {
              title: function(items) { return labels[items[0].dataIndex]; }
            }
          }
        },
        scales: {
          x: {
            grid: { display: false },
            ticks: { maxRotation: 45, font: { size: 11 }, maxTicksLimit: 15 }
          },
          y: {
            beginAtZero: true,
            ticks: { stepSize: 1, precision: 0 },
            grid: { color: 'rgba(0,0,0,0.06)' }
          }
        }
      }
    });
    charts.push(chart);
  }

  function drawPieChart(canvasId, tagData) {
    var ctx = document.getElementById(canvasId);
    if (!ctx || typeof Chart === 'undefined') return;
    var d = safeData(tagData.data);
    var l = (tagData.labels && tagData.labels.length) ? tagData.labels : ['暂无数据'];
    var paths = tagData.paths || [];
    var chart = new Chart(ctx, {
      type: 'doughnut',
      data: {
        labels: l,
        datasets: [{
          data: d,
          backgroundColor: CHART_COLORS.slice(0, l.length),
          borderWidth: 2,
          borderColor: '#fff'
        }]
      },
      options: {
        responsive: true,
        maintainAspectRatio: true,
        aspectRatio: 1.2,
        plugins: {
          legend: {
            position: 'right',
            labels: { font: { size: 12 }, padding: 10, boxWidth: 14 },
            onClick: function(e, legendItem) {
              legendClickFilter(legendItem, paths);
            }
          },
          tooltip: {
            callbacks: {
              label: function(item) {
                var total = 0;
                for (var i = 0; i < item.dataset.data.length; i++) total += item.dataset.data[i];
                var pct = total > 0 ? Math.round(item.raw / total * 100) : 0;
                return item.label + ': ' + item.raw + ' (' + pct + '%)';
              }
            }
          }
        }
      }
    });
    charts.push(chart);
  }

  function drawBarChart(canvasId, tagData) {
    var ctx = document.getElementById(canvasId);
    if (!ctx || typeof Chart === 'undefined') return;
    var d = safeData(tagData.data);
    var l = (tagData.labels && tagData.labels.length) ? tagData.labels : ['暂无数据'];
    var paths = tagData.paths || [];
    var chart = new Chart(ctx, {
      type: 'bar',
      data: {
        labels: l,
        datasets: [{
          label: '未完成数',
          data: d,
          backgroundColor: 'rgba(239,68,68,0.7)',
          borderColor: '#ef4444',
          borderWidth: 1,
          borderRadius: 4
        }]
      },
      options: {
        indexAxis: 'y',
        responsive: true,
        maintainAspectRatio: true,
        aspectRatio: 2,
        onClick: function(e, elements) {
          if (!elements.length) return;
          var path = paths[elements[0].index];
          if (path) {
            Store.setFilter(path);
            Store.setTab('all');
            closeStatsModal();
            TodoApp.UI.renderAll();
          }
        },
        onHover: function(e, elements) {
          e.native.target.style.cursor = elements.length ? 'pointer' : 'default';
        },
        plugins: {
          legend: { display: false },
          tooltip: {}
        },
        scales: {
          x: {
            beginAtZero: true,
            ticks: { stepSize: 1, precision: 0 },
            grid: { color: 'rgba(0,0,0,0.06)' }
          },
          y: {
            grid: { display: false },
            ticks: { font: { size: 12 } }
          }
        }
      }
    });
    charts.push(chart);
  }

  /* ===== Heatmap ===== */

  function drawHeatmap(containerId, heatmapData, startDate, endDate) {
    var container = document.getElementById(containerId);
    if (!container) return;
    container.innerHTML = '';

    // Day-of-week labels
    var dayLabels = document.createElement('div');
    dayLabels.className = 'heatmap-day-labels';
    dayLabels.innerHTML = '<span></span><span>一</span><span></span><span>三</span><span></span><span>五</span><span></span>';
    container.appendChild(dayLabels);

    var gridWrapper = document.createElement('div');
    gridWrapper.className = 'heatmap-grid-wrapper';

    var d = new Date(startDate);
    d.setDate(d.getDate() - d.getDay());

    var weeksContainer = document.createElement('div');
    weeksContainer.className = 'heatmap-weeks';

    var weekCount = 0;
    var lastMonth = -1;

    while (d <= endDate || d.getDay() !== 0) {
      var weekCol = document.createElement('div');
      weekCol.className = 'heatmap-week';

      for (var dayIdx = 0; dayIdx < 7; dayIdx++) {
        var cell = document.createElement('div');
        cell.className = 'heatmap-cell';

        if (d >= startDate && d <= endDate) {
          var key = formatDate(d);
          var count = heatmapData[key] || 0;
          cell.style.backgroundColor = getHeatmapColor(count);
          cell.title = key + ': ' + count + ' 个任务完成';
        } else {
          cell.style.backgroundColor = 'transparent';
          cell.style.pointerEvents = 'none';
        }

        weekCol.appendChild(cell);
        d.setDate(d.getDate() + 1);
      }

      weeksContainer.appendChild(weekCol);
      weekCount++;

      if (d > endDate && d.getDay() === 0) break;
      if (weekCount > 54) break;
    }

    var monthLabelsRow = buildMonthLabels(startDate, endDate, weekCount);

    gridWrapper.appendChild(monthLabelsRow);
    gridWrapper.appendChild(weeksContainer);
    container.appendChild(gridWrapper);

    // Legend
    var legend = document.createElement('div');
    legend.className = 'heatmap-legend';
    legend.innerHTML = '<span class="heatmap-legend-text">少</span>' +
      '<div class="heatmap-cell" style="background:#ebedf0"></div>' +
      '<div class="heatmap-cell" style="background:#c6e48b"></div>' +
      '<div class="heatmap-cell" style="background:#7bc96f"></div>' +
      '<div class="heatmap-cell" style="background:#239a3b"></div>' +
      '<div class="heatmap-cell" style="background:#196127"></div>' +
      '<span class="heatmap-legend-text">多</span>';
    container.appendChild(legend);
  }

  function buildMonthLabels(startDate, endDate, weekCount) {
    var row = document.createElement('div');
    row.className = 'heatmap-month-row';
    row.style.display = 'grid';
    row.style.gridTemplateColumns = 'repeat(' + weekCount + ', 14px)';
    row.style.gap = '3px';
    row.style.marginBottom = '4px';
    row.style.height = '16px';

    var d = new Date(startDate);
    d.setDate(d.getDate() - d.getDay());
    var lastMonth = -1;

    for (var w = 0; w < weekCount; w++) {
      var cell = document.createElement('div');
      cell.style.fontSize = '10px';
      cell.style.color = '#8b949e';
      cell.style.lineHeight = '16px';
      if (d.getMonth() !== lastMonth && d >= startDate) {
        lastMonth = d.getMonth();
        cell.textContent = (d.getMonth() + 1) + '月';
      }
      row.appendChild(cell);
      d.setDate(d.getDate() + 7);
    }
    return row;
  }

  function getHeatmapColor(count) {
    if (count === 0) return '#ebedf0';
    if (count <= 2) return '#c6e48b';
    if (count <= 5) return '#7bc96f';
    if (count <= 9) return '#239a3b';
    return '#196127';
  }

  /* ===== Public API ===== */

  TodoApp.UI = TodoApp.UI || {};
  TodoApp.UI.Stats = {
    openStatsModal: openStatsModal,
    closeStatsModal: closeStatsModal
  };

})(window);
