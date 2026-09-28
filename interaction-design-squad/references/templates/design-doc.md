# <产品> 设计文档

- 版本：v1.0
- 适用平台：移动端 / 平板端 / Web 端
- 更新日期：YYYY-MM-DD
- 真源说明：本文件是**视觉规范（令牌 + 组件 + 平台变体）的唯一真源**；视觉稿与开发实现都以此为准
- 风格库：ui-style-kit-css（`data-ui` / `data-theme` / `data-mode` 切换）

## 1. 产品与平台

- 产品定位：<一句话>
- 目标用户：<角色>
- 覆盖平台：<移动端 / 平板端 / Web 端>

## 2. 风格配置

| 平台 | data-ui | data-theme | data-mode | 说明 |
|---|---|---|---|---|
| 移动端 | usk-default | minimal-saas | light | <差异说明> |
| Web 端 | usk-default | minimal-saas | light | <差异说明> |

## 3. 设计令牌（--usk-*）

> 视觉稿与开发实现只允许使用本表登记的色值；新增色值必须先加进本表再使用（否则门禁判不合格）。

| 令牌 | 值 | 用途 |
|---|---|---|
| --usk-primary | #2563eb | 主色（主按钮 / 选中态 / 链接） |
| --usk-primary-hover | #1d4ed8 | 主色按下态 |
| --usk-primary-soft | #eff6ff | 主色浅底（标签 / 选中背景） |
| --usk-success | #16a34a | 成功 / 在线 |
| --usk-success-soft | #ecfdf5 | 成功浅底 |
| --usk-warning | #d97706 | 警告 / 待处理 |
| --usk-warning-soft | #fffbeb | 警告浅底 |
| --usk-danger | #dc2626 | 错误 / 离线 / 危险操作 |
| --usk-danger-soft | #fef2f2 | 错误浅底 |
| --usk-info | #0284c7 | 信息 / 提示 |
| --usk-info-soft | #f0f9ff | 信息浅底 |
| --usk-text | #0f172a | 主文本 |
| --usk-text-2 | #475569 | 次要文本 |
| --usk-text-3 | #94a3b8 | 辅助文本 / 占位 |
| --usk-text-inverse | #ffffff | 反白文本 |
| --usk-bg | #f5f6f8 | 页面背景 |
| --usk-surface | #ffffff | 卡片/容器表面 |
| --usk-surface-2 | #f8fafc | 次级表面（列表底） |
| --usk-surface-3 | #f1f5f9 | 三级表面（禁用/标签底） |
| --usk-border | #e5e7eb | 描边 / 分割线 |
| --usk-border-strong | #cbd5e1 | 强调描边 |
| --usk-canvas | #f0f0f0 | 视觉稿画布背景（仅设计呈现用） |
| --usk-frame | #0b0b0c | 手机/平板机身色（仅设计呈现用） |
| --usk-overlay | rgba(15,23,42,.45) | 弹层遮罩 |

**尺寸类令牌**

| 令牌 | 值 | 用途 |
|---|---|---|
| --usk-radius-sm / md / lg | 8px / 12px / 16px | 圆角层级 |
| --usk-space-xs / sm / md / lg / xl | 8px / 12px / 16px / 24px / 32px | 间距（8 点网格） |
| --usk-font-xs / sm / md / lg / xl | 12px / 13px / 15px / 17px / 22px | 字号层级（≤4 级） |
| --usk-control-h / -sm | 48px / 44px | 主按钮 / 次按钮高度 |
| --usk-touch-min | 44px | 最小触控目标 |
| --usk-navbar-h / --usk-tabbar-h | 48px / 64px | 导航栏 / 底部导航高度 |
| --usk-frame-mobile | 390px × 844px | 移动端呈现框架 |
| --usk-shadow-sm / md / lg | 0 1px 2px / 0 4px 12px / 0 12px 32px rgba(15,23,42,…) | 阴影层级 |

## 4. 组件规范（.ui-*）

| 组件类名 | 规范 |
|---|---|
| .ui-button / .ui-button.secondary | 主按钮：高 48px、圆角 12px、主色底反白字；次按钮：高 44px、白底主色字 + 描边 |
| .ui-card | 圆角 12px、内边距 16px、浅底 + 1px 描边，卡片间距 12px |
| .ui-list-item | 行高 ≥56px、左右内边距 16px、分割线 --usk-border |
| .ui-badge | 圆角 999px、字号 12px、语义色浅底 + 深字 |
| .ui-tabbar | 高 64px、absolute 贴框架底部、3–5 个入口、选中态主色 |
| .ui-input | 高 44px、圆角 8px、描边 --usk-border、聚焦主色描边 |
| .ui-dialog / .ui-toast | 圆角 16px / 12px，遮罩 --usk-overlay，弹层最大宽 320px |

## 5. 平台变体

| 平台 | 断点 / 框架 | 主要差异 |
|---|---|---|
| 移动端 | 390×844（375–430 区间） | 单列、底部 Tab、拇指热区、安全区留白 |
| 平板端 | 1024×768 横屏 / 768×1024 竖屏 | 双栏/分栏、触控目标 ≥44、横竖屏重排 |
| Web 端 | 1440×900（断点 ≥1200 / 992–1199 / 768–991 / <768） | 多列、hover/focus 反馈、键盘可达、无底部 Tab |

## 6. 变更记录

| 版本 | 日期 | 变更说明 |
|---|---|---|
| v1.0 | YYYY-MM-DD | 初版：建立令牌与组件基线 |
