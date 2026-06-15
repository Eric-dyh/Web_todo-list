(function(global) {
  'use strict';

  var TodoApp = global.TodoApp = global.TodoApp || {};

  /**
   * EventBus - 发布/订阅事件总线
   * 用于模块间解耦通信，替代直接跨模块函数调用。
   *
   * 用法：
   *   EventBus.on('data:changed', function(data) { ... });
   *   EventBus.off('data:changed', handler);
   *   EventBus.emit('data:changed', { source: 'taskStore' });
   *   EventBus.once('init', function() { ... });
   */
  var listeners = {};

  function on(event, callback) {
    if (!listeners[event]) listeners[event] = [];
    listeners[event].push(callback);
  }

  function off(event, callback) {
    if (!listeners[event]) return;
    if (!callback) { listeners[event] = []; return; }
    listeners[event] = listeners[event].filter(function(fn) { return fn !== callback; });
  }

  function emit(event, data) {
    if (!listeners[event]) return;
    var cbs = listeners[event].slice();
    for (var i = 0; i < cbs.length; i++) {
      try { cbs[i](data); } catch (e) { console.error('[EventBus] Error in "' + event + '" handler:', e); }
    }
  }

  function once(event, callback) {
    function wrapper(data) { off(event, wrapper); callback(data); }
    on(event, wrapper);
  }

  TodoApp.EventBus = {
    on: on,
    off: off,
    emit: emit,
    once: once
  };

})(window);
