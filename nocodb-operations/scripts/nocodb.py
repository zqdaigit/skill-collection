#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
nocodb.py - NocoDB 操作 CLI（Windows / macOS / Linux 通用，纯 Python 标准库）

基于实测验证的 NocoDB v2 REST API（2026.08.x 版本）封装：
  - 认证：优先 NOCODB_TOKEN（PAT，请求头 xc-token）；也可用邮箱密码登录（xc-auth）
  - 元数据：/api/v2/meta/...   数据：/api/v2/tables/{tableId}/records
  - 上传：/api/v2/storage/upload（返回数组！），挂附件 = PATCH 记录时给 Attachment 字段传
    [{path,title,mimetype,size}]

用法示例见 SKILL.md。所有命令输出 JSON 到 stdout，错误信息到 stderr。
"""
import argparse
import json
import os
import re
import sys
import urllib.error
import urllib.parse
import urllib.request
import uuid

BASE_URL = os.environ.get("NOCODB_URL", "http://192.168.199.41:8080")
TOKEN = os.environ.get("NOCODB_TOKEN", "")
EMAIL = os.environ.get("NOCODB_EMAIL", "")
PASSWORD = os.environ.get("NOCODB_PASSWORD", "")

# ID 前缀判断（NocoDB nanoid）
_WS_RE = re.compile(r"^w[a-z0-9]+$")
_BASE_RE = re.compile(r"^p[a-z0-9]+$")
_TBL_RE = re.compile(r"^m[a-z0-9]+$")
_FLD_RE = re.compile(r"^c[a-z0-9]+$")


def err(msg):
    print("error: " + str(msg), file=sys.stderr)
    sys.exit(1)


def api(method, path, token=None, data=None, raw_body=None, timeout=60):
    """请求封装。data=dict/列表 -> JSON 请求体；raw_body=bytes -> 原样请求体。"""
    url = BASE_URL + path
    req = urllib.request.Request(url, method=method)
    req.add_header("Accept", "application/json")
    if token:
        if token.startswith("nc_"):
            req.add_header("xc-token", token)
        else:
            req.add_header("xc-auth", token)
    body = None
    if raw_body is not None:
        body = raw_body
    elif data is not None:
        body = json.dumps(data, ensure_ascii=False).encode("utf-8")
        req.add_header("Content-Type", "application/json")
    try:
        with urllib.request.urlopen(req, body, timeout=timeout) as resp:
            text = resp.read().decode("utf-8", "replace")
            try:
                return resp.status, json.loads(text)
            except Exception:
                return resp.status, text
    except urllib.error.HTTPError as e:
        return e.code, e.read().decode("utf-8", "replace")


def get_token(args):
    """返回 (token, is_pat)。is_pat=True 走 xc-token，否则走 xc-auth。"""
    if args.token:
        return args.token, args.token.startswith("nc_")
    if TOKEN:
        return TOKEN, TOKEN.startswith("nc_")
    em = args.email or EMAIL
    pw = args.password or PASSWORD
    if em and pw:
        st, body = api("POST", "/api/v1/auth/user/signin", data={"email": em, "password": pw})
        if st != 200:
            err("登录失败(%s): %s" % (st, str(body)[:200]))
        return body["token"], False
    err("缺少认证：请用 --token（PAT）或 --email/--password，或设置 NOCODB_TOKEN/NOCODB_EMAIL/NOCODB_PASSWORD")


# ---------- ID 解析 ----------
def resolve_workspace(args, token, name):
    if _WS_RE.match(name or ""):
        return name
    st, body = api("GET", "/api/v3/meta/workspaces", token=token)
    if st == 200:
        for w in body.get("list", []):
            if w.get("title") == name:
                return w["id"]
    err("workspace not found: %s" % name)


def resolve_base(args, token, name):
    if _BASE_RE.match(name or ""):
        return name
    st, body = api("GET", "/api/v2/meta/bases?pageSize=100", token=token)
    if st != 200:
        err("list bases failed(%s): %s" % (st, str(body)[:200]))
    for b in body.get("list", []):
        if b.get("title") == name:
            return b["id"]
    err("base not found: %s" % name)


def resolve_table(args, token, base, name):
    if _TBL_RE.match(name or ""):
        return name
    st, body = api("GET", "/api/v2/meta/bases/%s/tables" % base, token=token)
    if st != 200:
        err("list tables failed(%s): %s" % (st, str(body)[:200]))
    for t in body.get("list", []):
        if t.get("title") == name:
            return t["id"]
    err("table not found: %s" % name)


def resolve_field(args, token, table, name):
    if _FLD_RE.match(name or ""):
        return name
    st, body = api("GET", "/api/v2/meta/tables/%s" % table, token=token)
    if st != 200:
        err("get table meta failed(%s): %s" % (st, str(body)[:200]))
    for c in body.get("columns", []):
        if c.get("title") == name:
            return c["id"]
    err("field not found: %s" % name)


def load_json_arg(args):
    if args.data_file:
        with open(args.data_file, "r", encoding="utf-8") as f:
            return json.load(f)
    if args.data:
        return json.loads(args.data)
    return None


# ---------- 命令实现 ----------
def cmd_version(args, token):
    st, body = api("GET", "/api/v1/version", token=token)
    print(json.dumps(body, ensure_ascii=False))


def cmd_workspace_list(args, token):
    st, body = api("GET", "/api/v3/meta/workspaces", token=token)
    print(json.dumps(body, ensure_ascii=False))


def cmd_base_list(args, token):
    ws = resolve_workspace(args, token, args.workspace) if args.workspace else None
    path = "/api/v2/meta/bases?pageSize=100" + ("&workspaceId=" + ws if ws else "")
    st, body = api("GET", path, token=token)
    if st != 200:
        err("list bases failed(%s): %s" % (st, str(body)[:300]))
    print(json.dumps(body.get("list", []), ensure_ascii=False, indent=1))


def cmd_table_list(args, token):
    base = resolve_base(args, token, args.base)
    st, body = api("GET", "/api/v2/meta/bases/%s/tables" % base, token=token)
    if st != 200:
        err("list tables failed(%s): %s" % (st, str(body)[:300]))
    print(json.dumps(body.get("list", []), ensure_ascii=False, indent=1))


def cmd_table_get(args, token):
    base = resolve_base(args, token, args.base)
    table = resolve_table(args, token, base, args.table)
    st, body = api("GET", "/api/v2/meta/tables/%s" % table, token=token)
    if st != 200:
        err("get table failed(%s): %s" % (st, str(body)[:300]))
    print(json.dumps(body, ensure_ascii=False, indent=1))


def cmd_field_list(args, token):
    base = resolve_base(args, token, args.base)
    table = resolve_table(args, token, base, args.table)
    st, body = api("GET", "/api/v2/meta/tables/%s" % table, token=token)
    if st != 200:
        err("get table failed(%s): %s" % (st, str(body)[:300]))
    cols = [{"id": c["id"], "title": c["title"], "uidt": c.get("uidt")} for c in body.get("columns", [])]
    print(json.dumps(cols, ensure_ascii=False, indent=1))


def cmd_table_create(args, token):
    base = resolve_base(args, token, args.base)
    payload = load_json_arg(args)
    if not payload or "title" not in payload:
        err("需提供 JSON: {\"title\":\"表名\",\"columns\":[{\"title\":\"列名\",\"uidt\":\"LongText\"},...]}")
    st, body = api("POST", "/api/v2/meta/bases/%s/tables" % base, token=token, data=payload)
    if st != 200:
        err("create table failed(%s): %s" % (st, str(body)[:300]))
    print(json.dumps({"id": body.get("id"), "title": body.get("title")}, ensure_ascii=False))


def cmd_table_delete(args, token):
    base = resolve_base(args, token, args.base)
    table = resolve_table(args, token, base, args.table)
    st, body = api("DELETE", "/api/v2/meta/tables/%s" % table, token=token)
    if st != 200:
        err("delete table failed(%s): %s" % (st, str(body)[:300]))
    print(json.dumps({"deleted": table}, ensure_ascii=False))


def cmd_record_list(args, token):
    base = resolve_base(args, token, args.base)
    table = resolve_table(args, token, base, args.table)
    page = args.page or 1
    limit = args.limit or 25
    path = "/api/v2/tables/%s/records?limit=%d&page=%d" % (table, limit, page)
    if args.where:
        path += "&where=" + urllib.parse.quote(args.where)
    st, body = api("GET", path, token=token)
    if st != 200:
        err("list records failed(%s): %s" % (st, str(body)[:300]))
    print(json.dumps(body, ensure_ascii=False, indent=1))


def cmd_record_get(args, token):
    base = resolve_base(args, token, args.base)
    table = resolve_table(args, token, base, args.table)
    st, body = api("GET", "/api/v2/tables/%s/records?limit=1&where=(Id,eq,%s)" % (table, args.row_id), token=token)
    if st != 200:
        err("get record failed(%s): %s" % (st, str(body)[:300]))
    print(json.dumps(body, ensure_ascii=False, indent=1))


def cmd_record_create(args, token):
    base = resolve_base(args, token, args.base)
    table = resolve_table(args, token, base, args.table)
    payload = load_json_arg(args)
    if payload is None:
        err("需提供 JSON: 记录字段对象")
    st, body = api("POST", "/api/v2/tables/%s/records" % table, token=token, data=payload)
    if st != 200:
        err("create record failed(%s): %s" % (st, str(body)[:300]))
    print(json.dumps(body, ensure_ascii=False))


def cmd_record_update(args, token):
    base = resolve_base(args, token, args.base)
    table = resolve_table(args, token, base, args.table)
    payload = load_json_arg(args)
    if payload is None:
        err("需提供 JSON: 要更新的字段对象")
    payload["Id"] = int(args.row_id)
    st, body = api("PATCH", "/api/v2/tables/%s/records" % table, token=token, data=payload)
    if st != 200:
        err("update record failed(%s): %s" % (st, str(body)[:300]))
    print(json.dumps(body, ensure_ascii=False))


def cmd_record_delete(args, token):
    base = resolve_base(args, token, args.base)
    table = resolve_table(args, token, base, args.table)
    # 实测本版本（2026.08.x）v2 无单行删除路由，走 v1 数据接口
    st, body = api("DELETE", "/api/v1/db/data/noco/%s/%s/%s" % (base, table, args.row_id), token=token)
    if st != 200:
        err("delete record failed(%s): %s" % (st, str(body)[:300]))
    print(json.dumps({"deleted": args.row_id}, ensure_ascii=False))


def cmd_record_count(args, token):
    base = resolve_base(args, token, args.base)
    table = resolve_table(args, token, base, args.table)
    path = "/api/v2/tables/%s/records?limit=1&page=1" % table
    st, body = api("GET", path, token=token)
    if st != 200:
        err("count failed(%s): %s" % (st, str(body)[:300]))
    print(json.dumps({"count": body.get("pageInfo", {}).get("totalRows")}, ensure_ascii=False))


def upload_attachment(args, token, path, fname):
    with open(path, "rb") as fp:
        fdata = fp.read()
    boundary = "----nc" + uuid.uuid4().hex
    parts = [
        ("--%s\r\n" % boundary).encode(),
        ('Content-Disposition: form-data; name="file"; filename="%s"\r\n' % fname).encode(),
        b"Content-Type: application/octet-stream\r\n\r\n",
        fdata,
        b"\r\n",
        ("--%s--\r\n" % boundary).encode(),
    ]
    req = urllib.request.Request(BASE_URL + "/api/v2/storage/upload", method="POST")
    req.add_header("Content-Type", "multipart/form-data; boundary=" + boundary)
    if token:
        req.add_header("xc-token" if token.startswith("nc_") else "xc-auth", token)
    try:
        with urllib.request.urlopen(req, b"".join(parts), timeout=120) as resp:
            data = json.loads(resp.read().decode("utf-8"))
            if isinstance(data, list) and data:
                return data[0]
            return data
    except urllib.error.HTTPError as e:
        return {"_err": e.code, "_msg": e.read().decode("utf-8", "replace")[:200]}


def cmd_attachment_upload2(args, token):
    base = resolve_base(args, token, args.base)
    table = resolve_table(args, token, base, args.table)
    field = resolve_field(args, token, table, args.field)
    atts = []
    for f in args.files:
        r = upload_attachment(args, token, f, os.path.basename(f))
        if "_err" in r:
            err("upload failed %s: %s" % (f, r))
        atts.append({k: r[k] for k in ("path", "title", "mimetype", "size") if k in r})
    payload = {args.field: atts, "Id": int(args.row_id)}
    st, body = api("PATCH", "/api/v2/tables/%s/records" % table, token=token, data=payload)
    if st != 200:
        err("attach failed(%s): %s" % (st, str(body)[:300]))
    print(json.dumps({"row": args.row_id, "attachments": atts}, ensure_ascii=False, indent=1))


# ---------- 入口 ----------
def main():
    global BASE_URL
    p = argparse.ArgumentParser(description="NocoDB 操作 CLI")
    p.add_argument("--url", default=BASE_URL)
    p.add_argument("--token", default="", help="NocoDB PAT 令牌（nc_ 开头）")
    p.add_argument("--email", default="")
    p.add_argument("--password", default="")
    sub = p.add_subparsers(dest="command", required=True)

    sp = sub.add_parser("version")
    sp.set_defaults(func=cmd_version)

    sp = sub.add_parser("workspace:list")
    sp.set_defaults(func=cmd_workspace_list)

    sp = sub.add_parser("base:list")
    sp.add_argument("--workspace")
    sp.set_defaults(func=cmd_base_list)

    for name, handler in [
        ("table:list", cmd_table_list), ("table:get", cmd_table_get), ("table:create", cmd_table_create),
        ("table:delete", cmd_table_delete), ("field:list", cmd_field_list),
    ]:
        sp = sub.add_parser(name)
        sp.add_argument("base")
        if name in ("table:get", "table:delete", "field:list"):
            sp.add_argument("table")
        if name == "table:create":
            sp.add_argument("--data")
            sp.add_argument("--data-file")
        sp.set_defaults(func=handler)

    for name, handler in [
        ("record:list", cmd_record_list), ("record:get", cmd_record_get), ("record:create", cmd_record_create),
        ("record:update", cmd_record_update), ("record:delete", cmd_record_delete), ("record:count", cmd_record_count),
    ]:
        sp = sub.add_parser(name)
        sp.add_argument("base")
        sp.add_argument("table")
        if name in ("record:get", "record:update", "record:delete"):
            sp.add_argument("row_id")
        if name == "record:list":
            sp.add_argument("page", nargs="?", type=int)
            sp.add_argument("limit", nargs="?", type=int)
            sp.add_argument("--where")
        if name in ("record:create", "record:update"):
            sp.add_argument("--data")
            sp.add_argument("--data-file")
        sp.set_defaults(func=handler)

    sp = sub.add_parser("attachment:upload")
    sp.add_argument("base")
    sp.add_argument("table")
    sp.add_argument("row_id")
    sp.add_argument("field")
    sp.add_argument("files", nargs="+")
    sp.set_defaults(func=cmd_attachment_upload2)

    args = p.parse_args()
    BASE_URL = args.url.rstrip("/")
    token, _ = get_token(args)
    args.func(args, token)


if __name__ == "__main__":
    main()
