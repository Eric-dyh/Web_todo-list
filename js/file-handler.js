(function(global) {
  'use strict';

  var TodoApp = global.TodoApp = global.TodoApp || {};
  var Utils = TodoApp.Utils;

  var STORAGE_KEY = 'todolist-data';
  var LISTS_STORAGE_KEY = 'todolist-lists';
  var FILE_HINT_KEY = 'todolist-file-hint';
  var DATA_VERSION = 2;
  var DEFAULT_FILENAME = 'tasks.json';   // 可配置的默认文件名

  var fileHandle = null;
  var fileName = null;
  var hasFSA = (typeof window.showOpenFilePicker === 'function');
  var dbPromise = null;       // Cached IndexedDB connection
  var onAfterLoad = null;    // Callback after data is loaded from file
  var saveIndicatorFn = null; // Callback for save indicator UI
  var toastFn = null;        // Callback for toast messages

  // 数据来源追踪：'handle' | 'fetch' | 'localstorage' | 'empty'
  var dataSource = 'empty';

  /* ---- Data envelope helpers ---- */
  function wrap(tasks, lists) { return { version: DATA_VERSION, tasks: tasks, lists: lists || [] }; }
  function unwrap(w) {
    if (w && typeof w.version === 'number' && Array.isArray(w.tasks)) {
      return { tasks: w.tasks, lists: Array.isArray(w.lists) ? w.lists : [] };
    }
    if (Array.isArray(w)) return { tasks: w, lists: [] };
    return null;
  }

  /* ---- IndexedDB (open once, reuse) ---- */
  function getDB() {
    if (dbPromise) return dbPromise;
    dbPromise = new Promise(function(rs, rj) {
      var r = indexedDB.open('TodoAppDB', 1);
      r.onupgradeneeded = function(e) {
        if (!e.target.result.objectStoreNames.contains('handles'))
          e.target.result.createObjectStore('handles');
      };
      r.onsuccess = function(e) { rs(e.target.result); };
      r.onerror = function() { rj(r.error); };
    });
    return dbPromise;
  }

  function storeFileHandle(h) {
    return getDB().then(function(db) {
      return new Promise(function(rs, rj) {
        var tx = db.transaction('handles', 'readwrite');
        tx.objectStore('handles').put(h, 'fileHandle');
        tx.oncomplete = function() { rs(); };
        tx.onerror = function() { rj(tx.error); };
      });
    });
  }

  function getStoredFileHandle() {
    return getDB().then(function(db) {
      return new Promise(function(rs, rj) {
        var tx = db.transaction('handles', 'readonly');
        var g = tx.objectStore('handles').get('fileHandle');
        g.onsuccess = function() { rs(g.result || null); };
        g.onerror = function() { rj(g.error); };
      });
    });
  }

  function clearStoredFileHandle() {
    return getDB().then(function(db) {
      return new Promise(function(rs, rj) {
        var tx = db.transaction('handles', 'readwrite');
        tx.objectStore('handles').delete('fileHandle');
        tx.oncomplete = function() { rs(); };
        tx.onerror = function() { rj(tx.error); };
      });
    });
  }

  /* ---- LocalStorage ---- */
  function loadFromLocalStorage() {
    try {
      var r = localStorage.getItem(STORAGE_KEY);
      if (r) {
        var p = JSON.parse(r);
        var result = unwrap(p);
        if (result) return result;
      }
    } catch (e) {}
    return null;
  }

  function loadListsFromLocalStorage() {
    try {
      var r = localStorage.getItem(LISTS_STORAGE_KEY);
      if (r) return JSON.parse(r);
    } catch (e) {}
    return null;
  }

  function saveToLocalStorage(tasks, lists) {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(wrap(tasks, lists)));
      if (lists) localStorage.setItem(LISTS_STORAGE_KEY, JSON.stringify(lists));
    } catch (e) {}
  }

  /* ---- File write ---- */
  function saveData(tasks, lists) {
    // 始终缓存到 localStorage
    saveToLocalStorage(tasks, lists);

    if (!fileHandle) {
      // 无写入句柄 → 仅本地存储；用户可通过"另存为"按钮显式保存
      if (saveIndicatorFn) saveIndicatorFn('saved-local');
      return;
    }

    fileHandle.createWritable().then(function(w) {
      return w.write(JSON.stringify(wrap(tasks, lists), null, 2)).then(function() { return w.close(); });
    }).then(function() {
      if (saveIndicatorFn) saveIndicatorFn('saved');
    }).catch(function() {
      // 写入失败（权限可能已失效），清除无效句柄
      fileHandle = null;
      fileName = null;
      dataSource = 'localstorage';
      clearStoredFileHandle().catch(function() {});
      if (saveIndicatorFn) saveIndicatorFn('saved-local');
      if (toastFn) toastFn('文件写入失败，权限可能已失效，请重新绑定文件', 'error');
    });
  }

  /* ---- Load data (tries localStorage, returns tasks+lists) ---- */
  function loadData() {
    var result = loadFromLocalStorage();
    if (result) return Promise.resolve(result);
    return Promise.resolve({ tasks: [], lists: [] });
  }

  /* ---- File open ---- */
  function openFile() {
    if (!hasFSA) return;
    window.showOpenFilePicker({
      types: [{ description: 'JSON Files', accept: { 'application/json': ['.json'] } }],
      multiple: false
    }).then(function(handles) {
      if (!handles || handles.length === 0) return;
      var handle = handles[0];
      return handle.getFile().then(function(file) {
        return file.text().then(function(text) {
          var parsed = JSON.parse(text);
          var result = unwrap(parsed);
          if (!result) throw new Error('格式不正确');
          fileHandle = handle;
          fileName = file.name;
          dataSource = 'handle';
          try { localStorage.setItem(FILE_HINT_KEY, fileName); } catch (e) {}
          storeFileHandle(handle).catch(function() {});

          if (hasExistingData()) {
            showMergeDialog().then(function(choice) {
              if (choice === 'cancel' || choice === null) return;
              if (choice === 'merge') {
                var existingTasks = TodoApp.TaskStore.getAllTasks();
                var existingLists = TodoApp.TaskStore.getAllLists();
                var merged = mergeData(result.tasks, result.lists, existingTasks, existingLists);
                applyLoadedData(merged.tasks, merged.lists, fileName, 'merge');
              } else {
                applyLoadedData(result.tasks, result.lists, fileName, 'overwrite');
              }
            });
          } else {
            applyLoadedData(result.tasks, result.lists, fileName, 'overwrite');
          }
        });
      });
    }).catch(function(e) {
      if (e.name !== 'AbortError') {
        if (toastFn) toastFn('打开文件失败', 'error');
      }
    });
  }

  function saveAsNewFile(tasks, lists) {
    if (!hasFSA) return;
    window.showSaveFilePicker({
      types: [{ description: 'JSON Files', accept: { 'application/json': ['.json'] } }],
      suggestedName: fileName || DEFAULT_FILENAME
    }).then(function(handle) {
      fileHandle = handle;
      fileName = handle.name || DEFAULT_FILENAME;
      dataSource = 'handle';
      try { localStorage.setItem(FILE_HINT_KEY, fileName); } catch (e) {}
      return storeFileHandle(handle).then(function() {
        // 写入数据
        return handle.createWritable().then(function(w) {
          return w.write(JSON.stringify(wrap(tasks, lists), null, 2)).then(function() { return w.close(); });
        });
      }).then(function() {
        if (saveIndicatorFn) saveIndicatorFn('saved');
        if (toastFn) toastFn('已保存到 ' + fileName, 'success');
        // 通知 UI 刷新文件区域（不弹 toast，仅刷新显示）
        if (onAfterLoad) onAfterLoad({ tasks: tasks, lists: lists, fileName: fileName, sourceChanged: true });
      });
    }).catch(function(e) {
      if (e.name !== 'AbortError') {
        if (toastFn) toastFn('保存文件失败', 'error');
        if (saveIndicatorFn) saveIndicatorFn('saved-local');
      }
    });
  }

  /* ---- Export / Import (non-FSA fallback) ---- */
  function exportJSON(tasks, lists) {
    var blob = new Blob([JSON.stringify(wrap(tasks, lists), null, 2)], { type: 'application/json' });
    var a = document.createElement('a');
    var now = new Date();
    a.href = URL.createObjectURL(blob);
    a.download = 'todo-data-' + now.getFullYear() + '-' + String(now.getMonth() + 1).padStart(2, '0') + '-' + String(now.getDate()).padStart(2, '0') + '.json';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(a.href);
    if (toastFn) toastFn('已导出JSON文件', 'success');
  }

  function importJSON() {
    var input = document.createElement('input');
    input.type = 'file'; input.accept = '.json,application/json'; input.style.display = 'none';
    document.body.appendChild(input);
    input.addEventListener('change', function() {
      var file = input.files[0];
      if (!file) { document.body.removeChild(input); return; }
      var reader = new FileReader();
      reader.onload = function(e) {
        try {
          var parsed = JSON.parse(e.target.result);
          var result = unwrap(parsed);
          if (!result) throw new Error('格式不正确');
          dataSource = 'localstorage';

          if (hasExistingData()) {
            showMergeDialog().then(function(choice) {
              if (choice === 'cancel' || choice === null) {
                document.body.removeChild(input);
                return;
              }
              if (choice === 'merge') {
                var existingTasks = TodoApp.TaskStore.getAllTasks();
                var existingLists = TodoApp.TaskStore.getAllLists();
                var merged = mergeData(result.tasks, result.lists, existingTasks, existingLists);
                applyLoadedData(merged.tasks, merged.lists, file.name, 'merge');
              } else {
                applyLoadedData(result.tasks, result.lists, file.name, 'overwrite');
              }
              document.body.removeChild(input);
            });
          } else {
            applyLoadedData(result.tasks, result.lists, file.name, 'overwrite');
            document.body.removeChild(input);
          }
        } catch (err) {
          if (onAfterLoad) onAfterLoad({ error: 'JSON解析失败' });
          document.body.removeChild(input);
        }
      };
      reader.onerror = function() {
        if (onAfterLoad) onAfterLoad({ error: '读取文件失败' });
        document.body.removeChild(input);
      };
      reader.readAsText(file);
    });
    var cleanup = function() {
      Utils.registerTimer(setTimeout(function() {
        if (input.parentNode && !input.files.length) document.body.removeChild(input);
        window.removeEventListener('focus', cleanup);
      }, 500));
    };
    window.addEventListener('focus', cleanup);
    input.click();
  }

  /* ---- Init: initialise IndexedDB ---- */
  function init() {
    return getDB().catch(function() { return null; });
  }

  /* ---- 步骤 1：尝试从 IndexedDB 恢复已授权的文件句柄 ---- */
  function restoreFileFromHandle() {
    return getStoredFileHandle().then(function(handle) {
      if (!handle) return null;
      return handle.queryPermission({ mode: 'readwrite' }).then(function(ps) {
        if (ps === 'granted') return handle;
        else if (ps === 'prompt') return handle.requestPermission({ mode: 'readwrite' }).then(function(ns) {
          return ns === 'granted' ? handle : null;
        });
        else return clearStoredFileHandle().then(function() { return null; });
      }).then(function(vh) {
        if (!vh) return null;
        return vh.getFile().then(function(f) {
          return f.text().then(function(tx) {
            var p = JSON.parse(tx);
            var result = unwrap(p);
            if (!result) return null;
            fileHandle = vh;
            fileName = f.name;
            dataSource = 'handle';
            try { localStorage.setItem(FILE_HINT_KEY, fileName); } catch (e) {}
            saveToLocalStorage(result.tasks, result.lists);
            return { tasks: result.tasks, lists: result.lists, fileName: fileName };
          });
        });
      });
    }).catch(function() {
      return clearStoredFileHandle().catch(function() {}).then(function() { return null; });
    });
  }

  /* ---- 步骤 2：通过 fetch 加载默认数据文件（只读） ---- */
  function fetchDefaultFile() {
    return fetch('./' + DEFAULT_FILENAME)
      .then(function(res) {
        if (!res.ok) return null;
        return res.text().then(function(text) {
          try {
            var parsed = JSON.parse(text);
            var result = unwrap(parsed);
            if (!result) return null;
            dataSource = 'fetch';
            saveToLocalStorage(result.tasks, result.lists);
            return { tasks: result.tasks, lists: result.lists, fileName: DEFAULT_FILENAME, readOnly: true };
          } catch (e) {
            return null;
          }
        });
      })
      .catch(function() {
        return null;
      });
  }

  /* ---- 自动加载：按优先级依次尝试 ---- */
  function autoLoad() {
    // 1) 恢复已授权的文件句柄
    return restoreFileFromHandle().then(function(result) {
      if (result && result.tasks && result.tasks.length > 0) {
        return { tasks: result.tasks, lists: result.lists || [], fileName: result.fileName, source: 'handle' };
      }
      // 2) fetch 同目录下的默认文件
      return fetchDefaultFile().then(function(fResult) {
        if (fResult && fResult.tasks && fResult.tasks.length > 0) {
          return { tasks: fResult.tasks, lists: fResult.lists || [], fileName: fResult.fileName, source: 'fetch' };
        }
        // 3) 回退到 localStorage 缓存
        var cached = loadFromLocalStorage();
        if (cached && cached.tasks && cached.tasks.length > 0) {
          dataSource = 'localstorage';
          return { tasks: cached.tasks, lists: cached.lists || [], fileName: null, source: 'localstorage' };
        }
        // 4) 空数据
        dataSource = 'empty';
        return { tasks: [], lists: [], fileName: null, source: 'empty' };
      });
    });
  }

  /* ---- Merge strategy ---- */
  function mergeData(newTasks, newLists, oldTasks, oldLists) {
    // Merge lists: old lists kept, new lists update name if ID matches, append if new
    var listMap = {};
    var i, j;
    for (i = 0; i < oldLists.length; i++) {
      listMap[oldLists[i].id] = oldLists[i];
    }
    for (j = 0; j < newLists.length; j++) {
      var nl = newLists[j];
      if (listMap[nl.id]) {
        listMap[nl.id].name = nl.name;
      } else {
        listMap[nl.id] = { id: nl.id, name: nl.name, createdAt: nl.createdAt || Date.now() };
      }
    }
    var mergedLists = [];
    var listKeys = Object.keys(listMap);
    for (i = 0; i < listKeys.length; i++) {
      mergedLists.push(listMap[listKeys[i]]);
    }

    // Merge tasks: new tasks completely overwrite old tasks with same ID
    var taskMap = {};
    for (i = 0; i < oldTasks.length; i++) {
      taskMap[oldTasks[i].id] = oldTasks[i];
    }
    for (j = 0; j < newTasks.length; j++) {
      taskMap[newTasks[j].id] = newTasks[j];
    }
    var mergedTasks = [];
    var taskKeys = Object.keys(taskMap);
    for (i = 0; i < taskKeys.length; i++) {
      mergedTasks.push(taskMap[taskKeys[i]]);
    }

    // Ensure all tasks reference valid lists; fall back to INBOX_ID
    var validListIds = {};
    for (i = 0; i < mergedLists.length; i++) {
      validListIds[mergedLists[i].id] = true;
    }
    for (i = 0; i < mergedTasks.length; i++) {
      if (!validListIds[mergedTasks[i].listId]) {
        mergedTasks[i].listId = TodoApp.TaskStore.INBOX_ID;
      }
    }

    return { tasks: mergedTasks, lists: mergedLists };
  }

  function applyLoadedData(tasks, lists, fileName, sourceType) {
    saveToLocalStorage(tasks, lists);
    if (onAfterLoad) onAfterLoad({ tasks: tasks, lists: lists, fileName: fileName, sourceType: sourceType });
  }

  function hasExistingData() {
    var existingTasks = TodoApp.TaskStore.getAllTasks();
    var existingLists = TodoApp.TaskStore.getAllLists();
    return existingTasks.length > 0 || (existingLists.length > 0 && !(existingLists.length === 1 && existingLists[0].id === 'inbox'));
  }

  function showMergeDialog() {
    return TodoApp.UI.showConfirmDialog({
      title: '数据已存在',
      message: '当前已有任务数据，请选择操作方式：',
      buttons: [
        { label: '取消', className: 'secondary', value: 'cancel' },
        { label: '合并', className: 'secondary', value: 'merge' },
        { label: '覆盖', className: 'primary', value: 'overwrite' }
      ]
    });
  }

  /* ---- Clear local cache ---- */
  function clearLocalCache() {
    try {
      localStorage.removeItem(STORAGE_KEY);
      localStorage.removeItem(LISTS_STORAGE_KEY);
      localStorage.removeItem(FILE_HINT_KEY);
    } catch (e) {}

    var req = indexedDB.deleteDatabase('TodoAppDB');
    req.onsuccess = function() {
      dbPromise = null;
      TodoApp.TaskStore.init([], []);
      fileHandle = null;
      fileName = null;
      dataSource = 'empty';
      TodoApp.UI.showWelcomeState();
      TodoApp.UI.renderAll();
      TodoApp.UI.renderSidebarFile();
      TodoApp.UI.updateLockOverlay();
      if (toastFn) toastFn('本地缓存已清除', 'success');
    };
    req.onerror = function() {
      if (toastFn) toastFn('清除 IndexedDB 失败', 'error');
    };
  }

  TodoApp.FileHandler = {
    get fileHandle() { return fileHandle; },
    get fileName() { return fileName; },
    get hasFSA() { return hasFSA; },
    get dataSource() { return dataSource; },
    get hasWriteAccess() { return hasFSA && fileHandle !== null; },
    get DEFAULT_FILENAME() { return DEFAULT_FILENAME; },
    set onAfterLoad(fn) { onAfterLoad = fn; },
    get saveIndicatorFn() { return saveIndicatorFn; },
    set saveIndicatorFn(fn) { saveIndicatorFn = fn; },
    set toastFn(fn) { toastFn = fn; },
    init: init,
    loadData: loadData,
    saveData: saveData,
    openFile: openFile,
    saveAsNewFile: saveAsNewFile,
    exportJSON: exportJSON,
    importJSON: importJSON,
    restoreFileFromHandle: restoreFileFromHandle,
    fetchDefaultFile: fetchDefaultFile,
    autoLoad: autoLoad,
    loadFromLocalStorage: loadFromLocalStorage,
    saveToLocalStorage: saveToLocalStorage,
    storeFileHandle: storeFileHandle,
    clearLocalCache: clearLocalCache
  };

})(window);
