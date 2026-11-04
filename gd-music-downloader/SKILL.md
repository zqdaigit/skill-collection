---
name: gd-music-downloader
description: 音乐下载｜找歌｜下歌｜GD音乐台 — 按歌名/歌手/专辑搜索歌曲并下载音频本体到本地，支持 FLAC 无损、断点续传、码率自动降级、批量下载、已下载自动去重（不会重复下载），纯 Python 标准库零依赖。触发词：「下载歌曲」「下歌」「找歌」「帮我下这首」「无损下载」「music.gdstudio.xyz」「GD音乐台」「专辑下载」「歌手下载」「批量下」「下过的歌」「重复下载」「gd_music」。
metadata:
  openclaw:
    requires:
      env: []
      bins:
        - python3
---

# GD音乐台 音乐搜索与下载

把「用户报一个歌名/歌手」变成「本地音频文件」。数据来自 GD音乐台 的公开聚合接口，
无需 token、cookie 或登录。

**默认只下载音频本体。** 不要主动加 `--lyric` / `--cover`，除非用户明确要歌词或封面。

## 前置检查

```bash
python3 <skill-dir>/scripts/gd_music.py --version
```

只需 Python 3.9+，无第三方依赖。若接口不通（DNS/超时），先问用户是否需要代理：
`--proxy http://127.0.0.1:10808`。**默认不要代理**——接口与音乐 CDN 均可直连。

## 下载目录与去重（重要）

**工具自带「已下载记录」，同一首歌不会重复下载**，不要自己维护清单，也不要先删记录。

- 目录解析优先级：`--out` > 环境变量 `GD_OUT` > `~/.gd_music/config.json` 的 `out`
  > `~/Music/GDMusic`。**不要写死路径**，让用户用配置文件决定落盘位置。
- 记录文件默认 `<下载目录>/.gd_library.json`，跟着曲库一起迁移。
- 去重按 `source:id` 主键，再用「歌手|歌名」兜底（同一首歌在不同音源 id 不同）。
  命中就打印 `= 已下载过…跳过`，**这是正常结果，不要当成失败**。
- 记录还在但文件被用户删了 → 自动重新下载（自愈），无需干预。
- `library` 子命令查看/过滤记录；`library --prune` 清掉文件已丢失的记录。
- `--force` 强制重下（换音质时用）。若新旧文件名不同，会提示被替换的旧文件路径，
  **把该路径转达给用户**让他决定是否删除，工具不擅自删文件。

```bash
python3 <skill-dir>/scripts/gd_music.py library            # 已下载清单
python3 <skill-dir>/scripts/gd_music.py library 周杰伦      # 按关键词过滤
python3 <skill-dir>/scripts/gd_music.py library --prune    # 清理失效记录
```

## 核心流程

### 1. 先搜索，确认版本再下载

用户给的歌名常常对应一堆翻唱/伴奏/搬运。**先搜再下**，不要盲下：

```bash
python3 <skill-dir>/scripts/gd_music.py search "周杰伦 晴天" --show 10
```

输出形如：

```
  1. [netease ] 晴天 — 周杰伦 《叶惠美》  id=186016
```

把候选列给用户确认（尤其是同名翻唱多的网络歌曲），或用户已给「歌名+歌手+专辑」三项时
直接精确匹配取 `id`。

### 2. 下载

```bash
# 自动挑最佳匹配（用户只给歌名时）
python3 <skill-dir>/scripts/gd_music.py grab "周杰伦 晴天" --br 999

# 精确下载（已知 id，最不容易下错，推荐）
python3 <skill-dir>/scripts/gd_music.py download \
    --source netease --id 186016 --name 晴天 --artist 周杰伦 --album 叶惠美 --br 999
```

### 3. 批量

`songs.txt` 每行一个关键词（`#` 开头为注释）：

```bash
python3 <skill-dir>/scripts/gd_music.py batch songs.txt --br 320 --concurrency 2
```

并发保持 ≤3，更高会触发源站限流。

## 必须遵守的三条规则

1. **码率要如实汇报。** 请求 `--br 999` 时源站经常只给 320k mp3，工具会自动降级并打印
   `! 源站无无损版本，已降到 320k`。**必须把这句转达给用户**，不能声称下到了无损。
   脚本按接口回传的真实码率标注，不要自己按请求值编造音质。
   **无损与否以实际文件格式判定**（`.flac` / `.wav`，或 `br>=740`）：一张 44.1kHz/16bit
   的 FLAC 常常只有 600~700 kbps，**看到 `br` 低于 740 不要就断定是有损**。
   拿不准就解 FLAC 的 STREAMINFO 头核对采样率/位深/声道。
2. **只下音频。** 歌词、封面、图片一律不下，除非用户点名要。
3. **交付时给出文件绝对路径 + 大小 + 实际码率。**

## 接口速查（脚本已封装，仅在需要扩展时参考）

统一入口 `GET https://music-api.gdstudio.xyz/api.php`（注意**不是** `music.gdstudio.xyz`，
后者 `api.php` 返回 401）。

| 用途 | 参数 |
|---|---|
| 搜索单曲/歌手 | `types=search&source=S&name=KW&count=30&pages=1` |
| 搜索专辑曲目 | `types=search_album&source=S&name=专辑名` |
| 搜索歌单曲目 | `types=search_playlist&source=S&name=歌单名` |
| 取播放直链 | `types=url&source=S&id=url_id&br=320` → `{"url","br","size"}` |
| 歌词 | `types=lyric&source=S&id=lyric_id` |
| 封面 | `types=pic&source=S&id=pic_id&size=500` |

返回的记录字段：`id / name / artist[] / album / pic_id / url_id / lyric_id / source`。
后续取址用 `url_id`，歌词用 `lyric_id`，封面用 `pic_id`（**三者互不相同**，
拿歌曲 id 当 pic_id 会 404）。

`br` 语义：`128/192/320` 有损；`999` FLAC 无损；`740` 各家无损；
响应 `br=-1` 获取失败 / `-2` 无版权 / `-3` 试听版。

取到的 `url` 是源站 CDN 直链且**有时效**，必须立刻下载，不要缓存 URL 稍后再用。

## 可用音源

只有三个：`netease`（网易云，首选，曲库最全）、`joox`、`bilibili`。
tencent / kuwo / kugou / migu / apple / ytmusic / qobuz / tidal / deezer / spotify
均返回 HTTP 400（服务端已下线），**不是本地网络问题，不要反复重试或试图绕过**。

`bilibili` 源返回的是视频搬运，标题常带「Hi-Res无损音质」「4K修复」字样，
且时长/音质不可控，除非用户点名，否则优先 `netease,joox`。

## 排错

| 现象 | 处理 |
|---|---|
| 搜出一堆翻唱 | 关键词带上歌手名；或让用户从 `--show` 列表里挑 `id` |
| 专辑搜索命中翻唱专辑 | 关键词写成 `"专辑名 歌手名"` |
| 下载中途 403 | CDN 直链过期，重新执行下载命令（脚本每次都会重新取址） |
| 接口超时 | 加 `--proxy http://127.0.0.1:10808`（v2rayN 默认端口）再试 |
| 无损文件很大 | 单首 FLAC 约 20–40 MB，批量前先估算磁盘 |

## 合规

GD音乐台 聚合各平台受版权保护的内容，官方要求使用其接口时**署名「GD音乐台
(music.gdstudio.xyz)」**，并明确**禁止商用、禁止二次分发**。请提示用户仅限个人试听。
