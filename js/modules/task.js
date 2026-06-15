(function(global) {
  'use strict';

  var TodoApp = global.TodoApp = global.TodoApp || {};

  /**
   * task.js - 任务模块入口
   * 拆分为三个子模块：
   *   - task-render.js  渲染函数（DOM 创建、原地更新）
   *   - task-edit.js    内联编辑逻辑
   *   - task-events.js  事件绑定
   *
   * 本文件负责将子模块的导出统一挂载到 TodoApp.UI.Tasks / TodoApp.Events.Tasks。
   */

  var Render = TodoApp.TaskRender;
  var Edit = TodoApp.TaskEdit;
  var Events = TodoApp.TaskEvents;

  /* ---- 统一导出 UI.Tasks（保持向后兼容） ---- */
  TodoApp.UI = TodoApp.UI || {};
  TodoApp.UI.Tasks = {
    renderTaskGroups: Render.renderTaskGroups,
    renderTaskList: Render.renderTaskList,
    createTaskElement: Render.createTaskElement,
    createSubtaskElement: Render.createSubtaskElement,
    updateSubtaskToggleInPlace: Render.updateSubtaskToggleInPlace,
    updateProgressCountInPlace: Render.updateProgressCountInPlace,
    updateTaskElementInPlace: Render.updateTaskElementInPlace,
    rebuildTaskElement: Render.rebuildTaskElement,
    updateTaskNoteInPlace: Render.updateTaskNoteInPlace,
    startSubtaskEdit: Edit.startSubtaskEdit,
    startSubtaskDateEdit: Edit.startSubtaskDateEdit,
    startTagEdit: Edit.startTagEdit,
    startTaskEdit: Edit.startTaskEdit,
    startDateEdit: Edit.startDateEdit,
    refreshDateLabel: Render.refreshDateLabel
  };

  /* ---- 统一导出 Events.Tasks ---- */
  TodoApp.Events = TodoApp.Events || {};
  TodoApp.Events.Tasks = { init: Events.init };

})(window);
