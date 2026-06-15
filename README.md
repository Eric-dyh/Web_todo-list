# Todo List

一个纯原生 JavaScript 构建的待办事项应用——无框架、无打包工具、无 npm。直接在浏览器中打开 `index.html` 即可使用。

![Chrome 推荐](https://img.shields.io/badge/Chrome-推荐-blue?logo=google-chrome)

## 功能特性

### 任务管理
- 创建任务，支持文本、截止日期、清单归属
- 在任务文本中使用 `#标签` 语法自动提取标签，支持多级标签（如 `#项目/前端/按钮`）
- 点击圆形复选框切换完成状态
- 双击任务文本、日期、子任务进入内联编辑（Enter 确认，Escape 取消）
- 右键任务可编辑备注、移动到清单、添加标签、删除等
- 支持子任务，每个子任务可独立设置截止日期、标签和备注

### 多选与批量操作
- **Ctrl+点击** 切换选中单个任务
- **Shift+点击** 范围选择
- **鼠标框选** 在空白区域拖拽绘制选区
- 批量操作栏支持：移动清单、设置日期、批量备注、批量标签、批量删除

### 拖放
- 任务拖到任务上 → 嵌套为子任务（自动检测循环依赖）
- 子任务拖到空白区域 → 提升为主任务
- 任务拖到侧边栏清单项 → 移动到该清单

### 筛选系统（四维正交筛选）
| 筛选维度 | 说明 |
|---------|------|
| 标签页 | 全部 · 今天 · 本周 · 已完成 |
| 清单 | 侧边栏点击清单 |
| 日期 | 日历点击某一天 |
| 标签 | 侧边栏或任务上的标签 pill |

四个维度可自由组合。

### 日历组件
- 月视图日历，支持前后翻页
- 日期圆点标记：橙色 = 逾期、灰色 = 未完成、绿色 = 全部完成
- 点击日期筛选对应任务
- 支持年月快速跳转（1900–2100）

### 统计看板
- 每日完成趋势折线图
- 已完成/未完成任务标签分布图
- GitHub 风格年度热力图
- 连续完成天数统计

### 标签系统
- 从任务文本中实时提取，无需手动管理
- 侧边栏展示为可折叠的标签树
- 双击标签可重命名（自动更新所有关联任务文本）
- 右键标签可删除
- 标签颜色基于路径自动计算（黄金比例 HSL 散列）

### 清单管理
- 收集箱（Inbox）始终存在，为新任务默认清单
- 右键清单可重命名、清空、删除
- 删除清单时可选择将任务移入收集箱或永久删除
- 每个清单显示未完成任务计数

### 文件持久化
采用四层持久化策略（按优先级）：

1. **File System Access API** — 原生文件句柄存储在 IndexedDB，可直接读写 `.json` 文件
2. **localStorage** — 始终作为缓存写入；无文件句柄时作为主存储
3. **IndexedDB** — 仅存储文件句柄
4. **导入/导出** — 不支持 FSA 的浏览器回退方案

打开已有数据的文件时，弹出合并对话框：取消 / 合并 / 覆盖。

### 响应式布局
- **≥1300px**：三栏布局（侧边栏 · 主内容 · 右侧日历栏）
- **1001–1280px**：右侧栏变为滑出抽屉
- **≤1000px**：侧边栏和右侧栏均为滑出抽屉

## 快速开始

```bash
# 克隆仓库
git clone <repo-url>
cd todo

# 直接用浏览器打开
# Windows
start index.html

# macOS
open index.html

# Linux
xdg-open index.html
```

推荐使用 Chrome 以获得完整的 File System Access API 支持。

### 调试模式

在 URL 后添加 `?debug` 参数启用调试控制台：

```
index.html?debug
```

可用命令：
- `TodoApp.Debug.state()` — 查看当前应用状态
- `TodoApp.Debug.tasks()` — 查看任务列表
- `TodoApp.Debug.trace()` — 追踪事件触发

## 技术架构

### 命名空间模式

所有代码通过 IIFE 挂载在全局 `TodoApp` 命名空间下：

```
TodoApp
├── TaskStore       # 中心数据存储
├── FileHandler     # 文件持久化
├── UI              # UI 渲染层
├── Utils           # 工具函数
├── EventBus        # 发布/订阅事件总线
├── Events          # 事件处理初始化
├── Debug           # 调试助手
├── MultiSelect     # 多选管理
└── ContextMenu     # 右键菜单
```

### 目录结构

```
├── index.html                 # 入口页面
├── css/
│   └── style.css              # 全部样式
├── js/
│   ├── main.js                # 启动入口
│   ├── utils.js               # 工具函数
│   ├── debug.js               # 调试工具
│   ├── task-store.js          # 数据存储
│   ├── file-handler.js        # 文件操作
│   ├── core/
│   │   └── event-bus.js       # 事件总线
│   ├── ui/
│   │   ├── dom-cache.js       # DOM 缓存
│   │   └── helpers.js         # UI 辅助函数
│   ├── modules/
│   │   ├── task*.js           # 任务渲染/编辑/事件
│   │   ├── tag.js             # 标签系统
│   │   ├── list.js            # 清单管理
│   │   ├── calendar.js        # 日历组件
│   │   ├── context-menu.js    # 右键菜单
│   │   ├── multiselect.js     # 多选功能
│   │   └── stats.js           # 统计看板
│   └── event-handlers/
│       ├── drag-events.js     # 拖放处理
│       └── event-init.js      # 事件初始化
```

### 数据模型

```javascript
// 任务
{
  id: string,
  text: string,          // 包含 #标签
  completed: boolean,
  dueDate: string | null,
  createdAt: string,
  completedAt: string | null,
  note: string,
  subtasks: Subtask[],
  listId: string
}

// 子任务
{
  id: string,
  text: string,
  completed: boolean,
  createdAt: string,
  dueDate: string | null,
  tags: string[],
  note: string
}

// 清单
{
  id: string,
  name: string,
  createdAt: string
}
```

数据以版本化信封格式持久化：`{ version: 2, tasks: [...], lists: [...] }`

### 外部依赖

| 依赖 | 版本 | 用途 |
|------|------|------|
| [Chart.js](https://www.chartjs.org/) | 4.4.0 | 统计看板图表（CDN 加载，加载失败时优雅降级） |

## 浏览器兼容性

| 功能 | Chrome | Edge | Firefox | Safari |
|------|--------|------|---------|--------|
| 核心功能 | ✅ | ✅ | ✅ | ✅ |
| File System Access API | ✅ | ✅ | ❌ | ❌ |
| 导入/导出回退 | ✅ | ✅ | ✅ | ✅ |

## 许可证

MIT
