***

name: nocodb-operations

description: "操作自建 / 局域网 NocoDB 实例的 REST API 技能：查看工作区 / Base / 表 / 字段，建表、增删改查记录、上传并挂载附件图片。当用户提到 NocoDB、nocodb、局域网数据库、商品 / 订单等业务表管理、把表格数据迁移进 NocoDB、或给出 http://IP:8080 形式的 NocoDB 地址时使用。提供 Windows 兼容的 Python CLI（scripts/nocodb.py），无需 curl/jq。"



***

# NocoDB 操作

操作 NocoDB（v2 REST API，实测兼容 2026.08.x 版本实例）。核心执行器是 `scripts/nocodb.py`（纯 Python 标准库，Windows/macOS/Linux 通用，**不依赖 curl/jq**）。

## 认证

两种方式（脚本自动识别）：



1. **PAT 令牌（推荐）**：NocoDB → 头像 → Team & Settings → API Tokens 创建，形如 `nc_pat_...`。请求头用 `xc-token`（不是 `xc-auth`！`xc-auth` 只用于登录返回的 JWT）。

2. **邮箱密码**：`--email <邮箱> --password <密码>`，脚本自动 POST `/api/v1/auth/user/signin` 换 JWT。

连接地址默认 `http://192.168.199.41:8080`，可用 `--url` 覆盖。也可用环境变量 `NOCODB_URL` / `NOCODB_TOKEN` / `NOCODB_EMAIL` / `NOCODB_PASSWORD`。

## 快速开始



```
\# 基本形式：python scripts/nocodb.py --token \<PAT> <命令>

\# 别名解析：命令参数既可传 ID（p开头=base、m开头=表、c开头=字段），也可传名称（自动解析）

python scripts/nocodb.py --token nc\_pat\_xxx version

python scripts/nocodb.py --token nc\_pat\_xxx base:list

python scripts/nocodb.py --token nc\_pat\_xxx table:list "Getting Started"

python scripts/nocodb.py --token nc\_pat\_xxx field:list "Getting Started" "商品"

python scripts/nocodb.py --token nc\_pat\_xxx record:count "Getting Started" "商品"
```

## 命令速查



| 命令                  | 用法                                                            | 说明                                                                        |
| ------------------- | ------------------------------------------------------------- | ------------------------------------------------------------------------- |
| `version`           | `version`                                                     | 查看实例版本                                                                    |
| `workspace:list`    | `workspace:list`                                              | 列工作区                                                                      |
| `base:list`         | `base:list [--workspace <名或ID>]`                              | 列 Base                                                                    |
| `table:list`        | `table:list <base>`                                           | 列表                                                                        |
| `table:get`         | `table:get <base> <table>`                                    | 表详情（含字段定义）                                                                |
| `field:list`        | `field:list <base> <table>`                                   | 列字段（id/title/uidt）                                                        |
| `table:create`      | `table:create <base> --data-file tbl.json`                    | 建表，JSON: `{"title":"表名","columns":[{"title":"列","uidt":"LongText"},...]}` |
| `table:delete`      | `table:delete <base> <table>`                                 | 删表（不可恢复！）                                                                 |
| `record:list`       | `record:list <base> <table> [page] [limit] [--where '(...)']` | 分页读记录，`--where` 用 `(字段,op,值)~and(...)` 语法                                 |
| `record:get`        | `record:get <base> <table> <rowId>`                           | 按行号查单条                                                                    |
| `record:create`     | `record:create <base> <table> --data-file rec.json`           | 插一行，JSON 为字段键值对，返回 `{"Id":N}`                                             |
| `record:update`     | `record:update <base> <table> <rowId> --data-file upd.json`   | 改一行，JSON 为要改的字段                                                           |
| `record:delete`     | `record:delete <base> <table> <rowId>`                        | 删一行                                                                       |
| `record:count`      | `record:count <base> <table>`                                 | 行数                                                                        |
| `attachment:upload` | `attachment:upload <base> <table> <rowId> <字段名> <文件...>`      | 上传文件并挂到某行附件字段（可一次多个文件）                                                    |

**Windows（PowerShell）注意**：JSON 一律先写成 UTF-8 文件再用 `--data-file` 传入，**禁止命令行内联 JSON**（引号会被 PS 拆散）。`&&` 等 shell 组合符不可用，拆成多次调用。

## 关键坑（实测踩过，务必遵守）



1. **附件上传返回数组**：`POST /api/v2/storage/upload`（multipart 字段名 `file`）返回的是**数组** `[{path,title,mimetype,size,signedPath}]`，不是对象。按对象解析会导致整行 422。

2. **挂附件格式**：附件字段写入 `[{"path":"download/...","title":"x.png","mimetype":"application/octet-stream","size":123}]`（必须含 `path`）。

3. **更新记录必须带 Id**：`PATCH /api/v2/tables/{id}/records` 的 body 要包含 `"Id": 行号`，否则 404「Record not found」。**不要**用 `/records/{rowId}` 子路径（本版本 404）。

4. **删除单行走 v1**：`DELETE /api/v1/db/data/noco/{baseId}/{tableId}/{rowId}`（v2 无单行删除路由）。删表用 `DELETE /api/v2/meta/tables/{tableId}`。

5. **多行文本用 LongText**：`uidt` 选 `LongText` 保留换行与区间文本（如 "1680\n1880"）；金额类字段勿用 Currency（本版本会丢数据），用 Number/LongText。

6. **翻页**：`record:list` 的 `pageInfo.isLastPage` 判断结束，大表按 `limit=500&page=N` 循环。

7. **ID 前缀**：workspace=`w`、base=`p`、table=`m`、field=`c`、view=`vw`。名称解析大小写敏感，找不到会报错退出。

## 参考



* `references/tencent-docs-extract.md`：从腾讯文档（[docs.qq.com](https://docs.qq.com)）**只读**提取文字网格与单元格内嵌图片的方法（适用于 "迁移腾讯文档→NocoDB" 场景；导出拿不到图片时的替代路径）。

* 本技能基于真实迁移项目沉淀：腾讯文档商品表（434 行 / 450 图）→ 局域网 NocoDB「商品」表。