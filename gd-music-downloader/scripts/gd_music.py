#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
gd_music.py — GD音乐台 (music.gdstudio.xyz) 音乐搜索 / 下载 CLI

纯 Python 3.9+ 标准库，零第三方依赖。

接口（实测确认，无需 token / cookie / 登录）:
    搜索   GET https://music-api.gdstudio.xyz/api.php?types=search&source=S&name=KW&count=N&pages=P
    取址   GET ...?types=url&source=S&id=ID&br=BR          -> {"url","br","size"}
    歌词   GET ...?types=lyric&source=S&id=ID              -> {"lyric"}
    封面   GET ...?types=pic&source=S&id=PIC_ID&size=SIZE  -> {"url"}

    可用音源: netease / joox / bilibili
    码率:     128 / 192 / 320 有损；740 / 999 请求无损（源站没有时自动降级）

环境变量:
    GD_OUT   默认下载目录（默认 ~/Music/GDMusic）
    GD_PROXY 默认 HTTP 代理（默认不使用；接口与 CDN 均可直连）

用法:
    gd_music.py search "周杰伦 晴天" --show 10
    gd_music.py grab   "周杰伦 晴天" --br 999
    gd_music.py download --source netease --id 3441643322 --name 稻香 --artist 周杰伦
    gd_music.py batch songs.txt --br 320

合规：本工具仅聚合 GD音乐台 的公开接口，请署名「GD音乐台 (music.gdstudio.xyz)」，
仅限个人试听，禁止商用与二次分发。
"""
from __future__ import annotations

import argparse
import concurrent.futures as cf
import json
import os
import re
import struct
import sys
import time
import unicodedata
import urllib.parse
import urllib.request

API = "https://music-api.gdstudio.xyz/api.php"
SITE = "https://music.gdstudio.xyz/"
UA = ("Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 "
      "(KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36")
SOURCES = ["netease", "joox", "bilibili"]
BR_LABEL = {128: "128k", 192: "192k", 320: "320k",
            740: "无损(740)", 999: "FLAC/无损"}
ILLEGAL = re.compile(r'[\\/:*?"<>|\r\n\t]')
AUDIO_EXT = (".mp3", ".flac", ".m4a", ".wav", ".ogg")


# --------------------------------------------------------------------------- #
# HTTP
# --------------------------------------------------------------------------- #
def _opener(proxy: str | None):
    if proxy:
        return urllib.request.build_opener(
            urllib.request.ProxyHandler({"http": proxy, "https": proxy}))
    return urllib.request.build_opener(urllib.request.ProxyHandler({}))


def http_get(url: str, proxy: str | None = None, timeout: int = 30,
             headers: dict | None = None) -> tuple[int, dict, bytes]:
    h = {"User-Agent": UA, "Referer": SITE, "Accept": "*/*"}
    if headers:
        h.update(headers)
    req = urllib.request.Request(url, headers=h)
    with _opener(proxy).open(req, timeout=timeout) as r:
        return r.status, dict(r.headers), r.read()


def api_get(types: str, proxy: str | None, retries: int = 3, **params):
    """Call api.php; direct first, then the proxy if one is configured."""
    q = urllib.parse.urlencode(
        {"types": types, **{k: v for k, v in params.items() if v is not None}})
    url = f"{API}?{q}"
    order = [None] + ([proxy] if proxy else [])
    last: Exception | None = None
    for attempt in range(retries):
        for px in order:
            try:
                st, _hd, body = http_get(url, proxy=px, timeout=30)
                if st == 200:
                    return json.loads(body.decode("utf-8", "replace"))
                last = RuntimeError(f"HTTP {st}")
            except Exception as e:  # noqa: BLE001
                last = e
        time.sleep(0.8 * (attempt + 1))
    raise RuntimeError(f"api `{types}` failed: {last}")


# --------------------------------------------------------------------------- #
# API wrappers
# --------------------------------------------------------------------------- #
def search(name: str, source: str = "netease", count: int = 30, pages: int = 1,
           proxy: str | None = None, types: str = "search") -> list[dict]:
    data = api_get(types, proxy, source=source, name=name, count=count, pages=pages)
    return data if isinstance(data, list) else []


def song_url(source: str, song_id: str, br: int, proxy: str | None = None):
    try:
        d = api_get("url", proxy, source=source, id=song_id, br=br)
        return d if isinstance(d, dict) and d.get("url") else None
    except Exception:  # noqa: BLE001
        return None


def song_lyric(source: str, lyric_id: str, proxy: str | None = None):
    try:
        d = api_get("lyric", proxy, source=source, id=lyric_id)
        return d.get("lyric") if isinstance(d, dict) else None
    except Exception:  # noqa: BLE001
        return None


def song_pic(source: str, pic_id: str, size: int = 500, proxy: str | None = None):
    try:
        d = api_get("pic", proxy, source=source, id=pic_id, size=size)
        return d.get("url") if isinstance(d, dict) else None
    except Exception:  # noqa: BLE001
        return None


# --------------------------------------------------------------------------- #
# helpers
# --------------------------------------------------------------------------- #
def safe(name: str, maxlen: int = 120) -> str:
    name = unicodedata.normalize("NFKC", name or "")
    name = ILLEGAL.sub(" ", name)
    name = re.sub(r"\s{2,}", " ", name).strip(" .")
    return name[:maxlen].rstrip(" .") or "untitled"


def pick_br_chain(br: int) -> list[int]:
    return {999: [999, 740, 320, 128],
            740: [740, 999, 320, 128],
            320: [320, 192, 128],
            192: [192, 128, 320],
            128: [128, 192, 320]}[br]


def download_file(url: str, dst: str, proxy: str | None = None,
                  expect: int | None = None, timeout: int = 120) -> int:
    """Stream url -> dst with resume + size verification. Returns bytes written."""
    tmp = dst + ".part"
    done = os.path.getsize(tmp) if os.path.exists(tmp) else 0
    for px in ([None, proxy] if proxy else [None]):
        try:
            headers = {"User-Agent": UA}
            if done:
                headers["Range"] = f"bytes={done}-"
            with _opener(px).open(
                    urllib.request.Request(url, headers=headers), timeout=timeout) as r:
                mode = "ab" if (r.status == 206 and done) else "wb"
                if mode == "wb":
                    done = 0
                with open(tmp, mode) as f:
                    while True:
                        chunk = r.read(1 << 16)
                        if not chunk:
                            break
                        f.write(chunk)
                        done += len(chunk)
            if expect and done < expect:
                raise RuntimeError(f"incomplete {done}/{expect}")
            os.replace(tmp, dst)
            return done
        except Exception as e:  # noqa: BLE001
            sys.stderr.write(f"    ! {'proxy' if px else 'direct'} route failed: {e}\n")
    raise RuntimeError("all download routes failed")


def _synchsafe(n: int) -> bytes:
    return bytes([(n >> 21) & 0x7F, (n >> 14) & 0x7F, (n >> 7) & 0x7F, n & 0x7F])


def write_id3(path: str, title: str, artist: str, album: str) -> None:
    """Minimal ID3v2.3 writer (TIT2/TPE1/TALB) so the audio file carries its tags."""
    with open(path, "rb") as f:
        head = f.read(10)
        body_off = 0
        if head[:3] == b"ID3":
            body_off = 10 + ((head[6] << 21) | (head[7] << 14) | (head[8] << 7) | head[9])
        f.seek(body_off)
        audio = f.read()

    def frame(fid: str, text: str) -> bytes:
        payload = b"\x01\xff\xfe" + text.encode("utf-16-le")   # 0x01 = UTF-16 + BOM
        return fid.encode() + struct.pack(">I", len(payload)) + b"\x00\x00" + payload

    tag = b"".join([frame("TIT2", title), frame("TPE1", artist), frame("TALB", album)])
    tmp = path + ".tag.tmp"
    with open(tmp, "wb") as f:
        f.write(b"ID3" + bytes([3, 0, 0]) + _synchsafe(len(tag)) + tag + audio)
    os.replace(tmp, path)


def _resolve_pic_id(source, title, artist, url_id, proxy):
    """网易云的 pic_id 与歌曲 id 不同；按歌名反查真实 pic_id。"""
    try:
        for r in search(title, source, 30, 1, proxy):
            if str(r.get("url_id")) == str(url_id) and r.get("pic_id"):
                return r["pic_id"]
    except Exception:  # noqa: BLE001
        pass
    return None


# --------------------------------------------------------------------------- #
# core
# --------------------------------------------------------------------------- #
def download_one(item: dict, outdir: str, br: int, want_lyric: bool,
                 want_cover: bool, want_tag: bool, proxy: str | None,
                 log=print) -> dict:
    src = item.get("source") or "netease"
    url_id = item.get("url_id") or item.get("id")
    title = item.get("name") or "untitled"
    artist = "、".join(item.get("artist") or []) or "未知歌手"
    album = item.get("album") or ""

    info, used_br = None, None
    for b in pick_br_chain(br):
        info = song_url(src, url_id, b, proxy)
        if info:
            # 用接口回传的**真实**码率：请求 999 时源站常常只给 320k mp3，
            # 按请求值标注会误导使用者。
            try:
                used_br = int(info.get("br") or b)
            except (TypeError, ValueError):
                used_br = b
            break
    if not info:
        return {"ok": False, "item": item, "error": "无可用播放地址（版权/下架）"}

    ext = os.path.splitext(urllib.parse.urlparse(info["url"]).path)[1].lower()
    if ext not in AUDIO_EXT:
        ext = ".flac" if (used_br or 0) >= 740 else ".mp3"
    # 无损与否以**实际文件格式**为准：接口回传的 br 是文件真实码率，
    # 一张 44.1kHz/16bit 的 FLAC 常常只有 600~700 kbps，用 br>=740 判无损会误报。
    lossless = ext in (".flac", ".wav") or (used_br or 0) >= 740
    if br >= 740 and not lossless:
        log(f"    ! 源站无无损版本，已降到 {BR_LABEL.get(used_br, used_br)}")

    base = safe(f"{artist} - {title}")
    os.makedirs(outdir, exist_ok=True)
    dst = os.path.join(outdir, f"{base}{ext}")

    label = f"FLAC 无损 {used_br}k" if lossless else BR_LABEL.get(used_br, used_br)
    log(f"  → {os.path.basename(dst)}  [{label}] "
        f"{info.get('size', 0) / 1048576:.1f}MB")
    n = download_file(info["url"], dst, proxy=proxy, expect=info.get("size"))
    log(f"    ✓ {n / 1048576:.2f}MB")

    if want_tag and ext == ".mp3":
        try:
            write_id3(dst, title, artist, album)
        except Exception as e:  # noqa: BLE001
            log(f"    ! 写标签失败: {e}")

    if want_lyric:
        lyr = song_lyric(src, item.get("lyric_id") or url_id, proxy)
        if lyr:
            with open(os.path.join(outdir, f"{base}.lrc"), "w", encoding="utf-8") as f:
                f.write(lyr)
            log("    ✓ 歌词 .lrc")

    if want_cover:
        pic_id = item.get("pic_id")
        if not pic_id or pic_id == url_id:
            pic_id = _resolve_pic_id(src, title, artist, url_id, proxy) or url_id
        pic = song_pic(src, pic_id, 500, proxy)
        if pic:
            pext = os.path.splitext(urllib.parse.urlparse(pic).path)[1].lower() or ".jpg"
            try:
                download_file(pic, os.path.join(outdir, f"{base}{pext}"), proxy=proxy)
                log(f"    ✓ 封面 {pext}")
            except Exception as e:  # noqa: BLE001
                log(f"    ! 封面失败: {e}")

    return {"ok": True, "file": dst, "bytes": n, "br": used_br,
            "lossless": lossless, "item": item}


# --------------------------------------------------------------------------- #
# matching
# --------------------------------------------------------------------------- #
def norm(s: str) -> str:
    s = unicodedata.normalize("NFKC", (s or "")).lower()
    return re.sub(r"[\s\-_()（）\[\]【】'\"!！?？.。]+", "", s)


def score(item: dict, keyword: str) -> int:
    kw = [norm(x) for x in re.split(r"[\s,，、]+", keyword) if norm(x)]
    name = norm(item.get("name", ""))
    artist = norm("".join(item.get("artist") or []))
    sc = 0
    for k in kw:
        if k == name:
            sc += 60
        elif k in name:
            sc += 25
        if k in artist:
            sc += 20
    title = item.get("name") or ""
    if "live" in title.lower():
        sc -= 8
    if len(title) > 25:                       # B站搬运标题通常很长
        sc -= 15
    if any(x in title for x in ("伴奏", "beat", "Beat", "纯音乐", "钢琴版", "指弹")):
        sc -= 30
    if item.get("source") in SOURCES:
        sc += (3 - SOURCES.index(item["source"])) * 2
    return sc


# --------------------------------------------------------------------------- #
# commands
# --------------------------------------------------------------------------- #
def cmd_search(a):
    rows: list[dict] = []
    for s in a.source.split(","):
        try:
            rows += search(a.keyword, s, a.limit, a.pages, a.proxy, a.types)
        except Exception as e:  # noqa: BLE001
            print(f"[{s}] 搜索失败: {e}")
    rows.sort(key=lambda r: -score(r, a.keyword))
    for i, r in enumerate(rows[: a.show], 1):
        print(f"{i:>3}. [{r.get('source','?'):<8}] {r.get('name','?')} — "
              f"{'、'.join(r.get('artist') or [])} 《{r.get('album','')}》  id={r.get('url_id')}")
    if a.json:
        with open(a.json, "w", encoding="utf-8") as f:
            json.dump(rows, f, ensure_ascii=False, indent=1)
        print(f"\n已保存 {len(rows)} 条 -> {a.json}")
    return rows


def cmd_grab(a):
    rows = cmd_search(argparse.Namespace(
        keyword=a.keyword, source=a.source, limit=a.limit, pages=a.pages,
        show=0, json=None, proxy=a.proxy, types=a.types))
    if not rows:
        print("没有搜索结果")
        return 1
    top = rows[: max(1, a.top)]
    print(f"\n准备下载 {len(top)} 首:")
    for r in top:
        print(f"   [{r['source']}] {r['name']} — {'、'.join(r.get('artist') or [])}")
    ok = sum(1 for r in top
             if download_one(r, a.out, a.br, a.lyric, a.cover,
                             not a.no_tag, a.proxy).get("ok"))
    print(f"\n完成 {ok}/{len(top)}  目录: {a.out}")
    return 0 if ok else 1


def cmd_download(a):
    item = {"source": a.source, "name": a.name or a.id,
            "artist": [a.artist] if a.artist else [], "album": a.album or "",
            "url_id": a.id, "lyric_id": a.id, "pic_id": a.pic_id}
    return 0 if download_one(item, a.out, a.br, a.lyric, a.cover,
                             not a.no_tag, a.proxy).get("ok") else 1


def cmd_batch(a):
    with open(a.file, encoding="utf-8") as f:
        kws = [ln.strip() for ln in f if ln.strip() and not ln.startswith("#")]
    print(f"批量下载 {len(kws)} 条")
    results = []
    with cf.ThreadPoolExecutor(max_workers=a.concurrency) as ex:
        futs = {ex.submit(cmd_grab, argparse.Namespace(
            keyword=k, source=a.source, limit=a.limit, pages=1, top=a.top,
            out=a.out, br=a.br, lyric=a.lyric, cover=a.cover,
            no_tag=a.no_tag, proxy=a.proxy, types=a.types)): k for k in kws}
        for fu in cf.as_completed(futs):
            k = futs[fu]
            try:
                fu.result()
                results.append((k, True))
            except Exception as e:  # noqa: BLE001
                results.append((k, False))
                print(f"[{k}] 失败: {e}")
    bad = [k for k, okk in results if not okk]
    print(f"\n批量结束: 成功 {len(results) - len(bad)} / {len(results)}")
    if bad:
        print("失败清单:", "; ".join(bad))
    return 0


# --------------------------------------------------------------------------- #
# CLI
# --------------------------------------------------------------------------- #
def default_out() -> str:
    return os.environ.get("GD_OUT") or os.path.join(
        os.path.expanduser("~"), "Music", "GDMusic")


def build_parser() -> argparse.ArgumentParser:
    p = argparse.ArgumentParser(
        prog="gd_music", description="GD音乐台 音乐搜索 / 下载（默认只下载音频本体）")
    p.add_argument("--proxy", default=os.environ.get("GD_PROXY") or None,
                   help="HTTP 代理；默认不用（接口与 CDN 均可直连）")
    p.add_argument("--out", default=default_out(), help="下载目录")
    p.add_argument("--version", action="version", version="gd_music 1.0.1")
    sub = p.add_subparsers(dest="cmd", required=True)

    def common(sp):
        sp.add_argument("--br", type=int, default=320, choices=[128, 192, 320, 740, 999],
                        help="128/192/320 有损；740/999 无损（无无损时自动降级）")
        sp.add_argument("--source", default="netease,joox,bilibili",
                        help="逗号分隔；实测可用 netease/joox/bilibili")
        sp.add_argument("--type", dest="types", default="search",
                        choices=["search", "search_album", "search_playlist"])
        sp.add_argument("--lyric", action="store_true",
                        help="额外下载 .lrc（默认不下）")
        sp.add_argument("--cover", action="store_true",
                        help="额外下载封面（默认不下）")
        sp.add_argument("--no-tag", action="store_true", help="不写入 mp3 ID3 标签")
        sp.add_argument("--limit", type=int, default=30)
        sp.add_argument("--pages", type=int, default=1)

    s = sub.add_parser("search", help="只搜索不下载")
    s.add_argument("keyword")
    s.add_argument("--show", type=int, default=20)
    s.add_argument("--json", help="结果写入 json 文件")
    common(s)
    s.set_defaults(func=cmd_search)

    g = sub.add_parser("grab", help="搜索并自动挑选最佳结果下载")
    g.add_argument("keyword")
    g.add_argument("--top", type=int, default=1)
    common(g)
    g.set_defaults(func=cmd_grab)

    d = sub.add_parser("download", help="按 source+id 精确下载")
    d.add_argument("--id", required=True)
    d.add_argument("--name")
    d.add_argument("--artist")
    d.add_argument("--album")
    d.add_argument("--pic-id")
    d.add_argument("--source", default="netease")
    d.add_argument("--br", type=int, default=320, choices=[128, 192, 320, 740, 999])
    d.add_argument("--lyric", action="store_true")
    d.add_argument("--cover", action="store_true")
    d.add_argument("--no-tag", action="store_true")
    d.set_defaults(func=cmd_download)

    b = sub.add_parser("batch", help="文本文件批量下载（每行一个关键词）")
    b.add_argument("file")
    b.add_argument("--top", type=int, default=1)
    b.add_argument("--concurrency", type=int, default=2)
    common(b)
    b.set_defaults(func=cmd_batch)
    return p


def main(argv=None) -> int:
    if sys.stdout.encoding and sys.stdout.encoding.lower() not in ("utf-8", "utf8"):
        try:
            sys.stdout.reconfigure(encoding="utf-8")
        except Exception:  # noqa: BLE001
            pass
    a = build_parser().parse_args(argv)
    if (a.proxy or "").lower() in ("none", "off", ""):
        a.proxy = None
    rc = a.func(a)
    return rc if isinstance(rc, int) else 0


if __name__ == "__main__":
    sys.exit(main())
