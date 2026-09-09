# 腾讯文档（docs.qq.com）只读数据提取

场景：腾讯文档在线表格（sheet）需要迁到 NocoDB / 其他库，但「导出」拿不到图片、或超过约 600 行需要登录。此方法**只读页面内存**，不编辑源文档。

适用版本：2026 年实测可用（NocoDB 迁移项目验证，434 行文字 + 450 张图全部提取成功）。

## 前置

- 浏览器已登录腾讯文档、且打开目标 sheet（`https://docs.qq.com/sheet/<ID>?tab=<sheetId>`）。
- 通过 `computer_use_tool`（plane="bu"）执行 `bu.js`；**bu.js 传多行/含格式化代码会静默返回 `{}`**，必须写成**单行紧凑 JS**（这是最易踩的坑）。

## 1. 文字网格

工作表对象在 `window.SpreadsheetApp.workbook.worksheetManager.sheetList[i]`（i 为目标 sheet 索引，通常 0）。

单元格值：`cellDataGrid._kK[blockRow][0]._Ao[bi][c].value`
- `blockRow = 行号 // 64`，`bi = 行号 % 64`，`c = 列号`（0 起）。
- 只读 value 字段，跳过空单元格；可同时取 `row`/`col` 锚点，用于与图片对齐。
- 数据范围：先取 `usedRange`（行数×列数），Ctrl+End 可确认末尾。

## 2. 单元格内嵌图片

图片：`window.SpreadsheetApp.workbook.cellExtendedManager._ALH.get('<sheetId>')._kK[blockRow][0]._Ao[bi][c].url`

- `<sheetId>` 即 URL 的 `tab=` 参数（如 `BB08J2`）。
- 每个非空 `url` 即一张单元格内嵌图，带行/列锚点。
- 浮动图在 `drawingManager.drawingMap`（含锚点 row/col 与 link）。

## 3. 下载图片

- 图片 URL 形如 `https://docimg<N>.docs.qq.com/image/<id>.png?w=..&h=..`。
- 下载必须带请求头 **`Referer: https://docs.qq.com/`**，否则 403。
- 个别 SSL 瞬时错误：用 `curl.exe --retry 3 --retry-all-errors`（Windows 下 `curl` 是 PS 别名，务必带 `.exe`）。
- 文件名按 manifest 序号（img_0001...）与行号映射落盘，便于后续批量挂到 NocoDB 附件字段。

## 4. 与 NocoDB 对接

- 文字与图片按「源行号」合并（一张图可有多个单元格、一行可有多个图）。
- NocoDB 上传/挂图走 `scripts/nocodb.py attachment:upload`（见 SKILL.md 命令速查与关键坑）。

## 安全边界

- 全程只读：不调用任何写接口、不点击编辑按钮；用户明确禁止编辑源文档时尤其如此。
- 提取完成后可关掉页面；数据落盘为 JSON（grid_all / img_grid_all / manifest），便于重放。
