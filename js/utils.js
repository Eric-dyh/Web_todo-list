(function(global) {
  'use strict';

  var TodoApp = global.TodoApp = global.TodoApp || {};

  var TAG_REGEX = /#[^\s#]+/g;
  var MAX_TAG_LEVELS = 7;

  function $(sel) { return document.querySelector(sel); }

  function escapeRegex(s) { return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); }

  function generateId() {
    if (typeof crypto !== 'undefined' && crypto.randomUUID) {
      try { return crypto.randomUUID(); } catch (e) {}
    }
    return Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 8);
  }

  function getTodayStr() {
    var d = new Date();
    return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  }

  function formatDueDate(ds) {
    if (!ds) return null;
    var p = ds.split('-');
    if (p.length !== 3) return ds;
    var y = parseInt(p[0], 10), m = parseInt(p[1], 10), d = parseInt(p[2], 10);
    var today = new Date();
    var ts = new Date(today.getFullYear(), today.getMonth(), today.getDate());
    var tgt = new Date(y, m - 1, d);
    var diff = Math.round((tgt.getTime() - ts.getTime()) / 86400000);
    if (diff === 0) return '今天';
    if (diff === -1) return '昨天';
    if (diff === 1) return '明天';
    if (y === today.getFullYear()) return String(m).padStart(2, '0') + '/' + String(d).padStart(2, '0');
    return y + '/' + String(m).padStart(2, '0') + '/' + String(d).padStart(2, '0');
  }

  function extractTags(text) {
    var tags = [], match;
    TAG_REGEX.lastIndex = 0;
    while ((match = TAG_REGEX.exec(text)) !== null) {
      var raw = match[0], path = raw.slice(1);
      if (path === '' || path.charAt(path.length - 1) === '/' || path.indexOf('//') !== -1) continue;
      var segs = path.split('/');
      if (segs.length > MAX_TAG_LEVELS) continue;
      var ok = true;
      for (var i = 0; i < segs.length; i++) { if (segs[i] === '') { ok = false; break; } }
      if (!ok) continue;
      tags.push(path);
    }
    return tags;
  }

  /* Golden-ratio hash → HSL color with configurable saturation/lightness */
  function getSoftColor(id, satBg, lightBg, satText, lightText) {
    var h = 0;
    for (var i = 0; i < id.length; i++) {
      h = ((h << 5) - h) + id.charCodeAt(i);
      h |= 0;
    }
    var hue = ((Math.abs(h) * 0.618033988749895) % 1) * 360;
    return {
      bg: 'hsl(' + Math.round(hue) + ', ' + satBg + '%, ' + lightBg + '%)',
      text: 'hsl(' + Math.round(hue) + ', ' + satText + '%, ' + lightText + '%)'
    };
  }

  /* Tag colors: soft pastel background, legible dark text */
  function getTagColor(fp, cache) {
    if (cache[fp]) return cache[fp];
    var c = getSoftColor(fp, 24, 92, 34, 42);
    cache[fp] = c;
    return c;
  }

  /* List colors: slightly more saturated than tags for badge distinction */
  function getListSoftColor(listId) {
    return getSoftColor(listId, 20, 88, 30, 40);
  }

  /* Legacy: single HSL string for sidebar list dot (more vivid) */
  function getListColor(id) {
    return getSoftColor(id, 40, 65, 0, 0).bg;
  }

  function renderTaskDisplay(text, cache) {
    var tags = extractTags(text);
    var dt = text.replace(/#[^\s#]+/g, '').replace(/\s+/g, ' ').trim();
    var pillsArray = [];
    for (var i = 0; i < tags.length; i++) {
      var c = getTagColor(tags[i], cache);
      pillsArray.push({ fullPath: tags[i], displayName: tags[i].split('/').pop(), color: c });
    }
    return { displayText: dt, pillsArray: pillsArray };
  }

  /* Build a nested tag tree from all tasks */
  function buildTagTree(tasks) {
    var all = {};
    for (var i = 0; i < tasks.length; i++) {
      var tags = extractTags(tasks[i].text);
      for (var j = 0; j < tags.length; j++) all[tags[j]] = true;
    }
    var root = { children: {} };
    var keys = Object.keys(all);
    for (var p = 0; p < keys.length; p++) {
      var fp = keys[p], segs = fp.split('/'), node = root, acc = '';
      for (var s = 0; s < segs.length; s++) {
        acc += (s === 0 ? '' : '/') + segs[s];
        if (!node.children[acc]) node.children[acc] = { name: segs[s], fullPath: acc, children: {} };
        node = node.children[acc];
      }
    }
    return root;
  }

  /* Count distinct tag paths across tasks (onlyIncomplete defaults to true) */
  function getTotalTagCount(tasks, onlyIncomplete) {
    if (onlyIncomplete === undefined) onlyIncomplete = true;
    var allTags = {};
    for (var i = 0; i < tasks.length; i++) {
      if (onlyIncomplete && tasks[i].completed) continue;
      var tags = extractTags(tasks[i].text);
      for (var j = 0; j < tags.length; j++) {
        allTags[tags[j]] = true;
      }
    }
    return Object.keys(allTags).length;
  }

  function countTasksForTag(fp, tasks, onlyIncomplete) {
    if (onlyIncomplete === undefined) onlyIncomplete = true;
    var seen = {}, cnt = 0;
    for (var i = 0; i < tasks.length; i++) {
      if (onlyIncomplete && tasks[i].completed) continue;
      var tags = extractTags(tasks[i].text);
      for (var j = 0; j < tags.length; j++) {
        if (tags[j] === fp || tags[j].indexOf(fp + '/') === 0) {
          if (!seen[tasks[i].id]) { seen[tasks[i].id] = true; cnt++; }
          break;
        }
      }
    }
    return cnt;
  }

  /* Collect all unique tag paths across given tasks */
  function collectAllUniqueTags(taskList) {
    var all = {};
    for (var i = 0; i < taskList.length; i++) {
      var tags = extractTags(taskList[i].text);
      for (var j = 0; j < tags.length; j++) all[tags[j]] = true;
    }
    return Object.keys(all).sort(function(a, b) { return a.localeCompare(b, 'zh'); });
  }

  /* Timer manager — tracks all timeouts for cleanup */
  var timers = [];
  function registerTimer(id) { timers.push(id); return id; }
  function clearTimer(id) { var idx = timers.indexOf(id); if (idx !== -1) timers.splice(idx, 1); clearTimeout(id); }
  function clearAllTimers() { for (var i = 0; i < timers.length; i++) clearTimeout(timers[i]); timers = []; }

  /* Debounce helper */
  function createDebouncer(ms) {
    var timer = null;
    return function(fn) {
      if (timer) clearTimer(timer);
      timer = registerTimer(setTimeout(function() { timer = null; fn(); }, ms));
    };
  }

  TodoApp.Utils = {
    $: $,
    escapeRegex: escapeRegex,
    generateId: generateId,
    getTodayStr: getTodayStr,
    formatDueDate: formatDueDate,
    extractTags: extractTags,
    getTagColor: getTagColor,
    getListColor: getListColor,
    getListSoftColor: getListSoftColor,
    renderTaskDisplay: renderTaskDisplay,
    buildTagTree: buildTagTree,
    getTotalTagCount: getTotalTagCount,
    countTasksForTag: countTasksForTag,
    collectAllUniqueTags: collectAllUniqueTags,
    registerTimer: registerTimer,
    clearTimer: clearTimer,
    clearAllTimers: clearAllTimers,
    createDebouncer: createDebouncer,
    TAG_REGEX: TAG_REGEX
  };

})(window);
