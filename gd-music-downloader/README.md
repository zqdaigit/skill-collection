# gd-music-downloader

一个 **Agent Skill**：让任意支持 [Agent Skills](https://agentskills.io) 规范的 agent
（Claude Code / DeepSeek Harness / Codex / Gemini CLI / opencode 等）具备
「按歌名找歌并下载音频」的能力。

数据源是 [GD音乐台 (music.gdstudio.xyz)](https://music.gdstudio.xyz) 的公开聚合接口，
无需 token / cookie / 登录。脚本是**纯 Python 3.9+ 标准库，零第三方依赖**。

## 目录结构

```
gd-music-downloader/
├── SKILL.md            # agent 读取的指令（frontmatter 的 description 是唯一的发现入口）
├── skill.json          # 元数据：版本 / tags / permissions
├── README.md
└── scripts/
    └── gd_music.py     # 实际干活的 CLI
```

## 安装

技能就是一个文件夹，放进 agent 的技能目录即可，**不需要注册或构建**。

| Agent | 目标目录 |
|---|---|
| DeepSeek Harness / 通用 | `~/.agents/skills/gd-music-downloader/` |
| Claude Code | `~/.claude/skills/gd-music-downloader/` |
| 仅当前项目 | `<repo>/skills/gd-music-downloader/` |

```bash
# 通用安装（Linux / macOS）
git clone <your-repo-url> /tmp/gdmd
mkdir -p ~/.agents/skills
cp -r /tmp/gdmd/gd-music-downloader ~/.agents/skills/

# Windows PowerShell
git clone <your-repo-url> $env:TEMP\gdmd
New-Item -ItemType Directory -Force "$env:USERPROFILE\.agents\skills" | Out-Null
Copy-Item -Recurse -Force "$env:TEMP\gdmd\gd-music-downloader" "$env:USERPROFILE\.agents\skills\"
```

装好后重启会话，对 agent 说「帮我下载周杰伦的《晴天》，要无损」即可触发。

## 直接当 CLI 用（不装技能也行）

任何有 shell 的 agent 都能直接调：

```bash
python3 scripts/gd_music.py search "周杰伦 晴天" --show 10
python3 scripts/gd_music.py grab   "周杰伦 晴天" --br 999
python3 scripts/gd_music.py download --source netease --id 186016 \
        --name 晴天 --artist 周杰伦 --album 叶惠美 --br 999
python3 scripts/gd_music.py batch examples/songs.txt --br 320 --concurrency 2
```

### 子命令

| 命令 | 作用 |
|---|---|
| `search KW` | 只搜索，列出候选与 `id` |
| `grab KW` | 搜索 + 按打分挑最佳 + 下载（`--top N` 下前 N 条） |
| `download --id` | 按 `source + id` 精确下载，最不容易下错 |
| `batch FILE` | 文本文件批量，每行一个关键词 |
| `library [KW]` | 查看已下载记录，可按歌手/歌名/专辑过滤；`--prune` 清理失效记录 |

### 常用参数

| 参数 | 说明 |
|---|---|
| `--br` | `128` / `192` / `320` / `740` / `999`（740、999 为无损请求，无无损时自动降级） |
| `--out DIR` | 下载目录；默认取 `GD_OUT` → 配置文件 `out` → `~/Music/GDMusic` |
| `--library PATH` | 已下载记录文件，默认 `<下载目录>/.gd_library.json` |
| `--force` | 忽略已下载记录，强制重新下载 |
| `--source` | 逗号分隔音源，默认 `netease,joox,bilibili` |
| `--type` | `search`（单曲/歌手）/ `search_album`（专辑）/ `search_playlist`（歌单） |
| `--proxy` | HTTP 代理，默认**不使用**；可用环境变量 `GD_PROXY` 设置 |
| `--lyric` / `--cover` | 额外下载歌词 / 封面，**默认关闭** |
| `--no-tag` | 不给 mp3 写 ID3 标签 |

## 已下载去重

工具在音乐库里维护 `.gd_library.json`，**下过的歌不会重复下载**：

- 主键 `source:id`，再用「歌手|歌名」兜底（同一首歌在不同音源 id 不同）。
- 命中时打印 `= 已下载过（按id匹配），跳过`，属于正常结果。
- 记录还在但文件被删 → 自动重新下载（自愈），无需干预。
- `--force` 强制重下；若新旧文件名不同（例如从 320k 换成 FLAC），会提示被替换的
  旧文件路径，由你决定是否删除——工具不擅自删文件。

记录条目示例：

```json
{ "key": "netease:2660523704", "title_key": "程奎|远山少年",
  "source": "netease", "id": "2660523704",
  "title": "远山少年", "artist": "程奎", "album": "远山少年",
  "br": 685, "lossless": true, "bytes": 17633000,
  "file": "Y:\\Music\\程奎 - 远山少年.flac",
  "downloaded_at": "2026-11-04T16:29:31+0800" }
```

### 配置文件

`~/.gd_music/config.json`（可选，不存在则用默认值）：

```json
{ "out": "Y:\\Music", "library": "Y:\\Music\\.gd_library.json" }
```

### 环境变量

| 变量 | 作用 |
|---|---|
| `GD_OUT` | 下载目录（优先级高于配置文件） |
| `GD_LIBRARY` | 记录文件路径 |
| `GD_PROXY` | HTTP 代理，例如 `http://127.0.0.1:10808` |

## 接口说明

统一入口 `GET https://music-api.gdstudio.xyz/api.php`（**不是** `music.gdstudio.xyz`，
后者的 `api.php` 返回 401）。

| 用途 | 参数 |
|---|---|
| 搜索单曲/歌手 | `types=search&source=S&name=KW&count=30&pages=1` |
| 搜索专辑曲目 | `types=search_album&source=S&name=专辑名` |
| 搜索歌单曲目 | `types=search_playlist&source=S&name=歌单名` |
| 取播放直链 | `types=url&source=S&id=url_id&br=320` |
| 歌词 | `types=lyric&source=S&id=lyric_id` |
| 封面 | `types=pic&source=S&id=pic_id&size=500` |

**可用音源只有三个**：`netease`、`joox`、`bilibili`。
tencent / kuwo / kugou / migu / apple / ytmusic / qobuz / tidal / deezer / spotify
目前返回 HTTP 400（服务端已下线）。

接口与音乐 CDN 均可**国内直连**，无需代理；网页版 `music.gdstudio.xyz` 本身在部分地区不可达。

## 已知限制

- 请求无损时源站可能只给 320k mp3。脚本会**自动降级并按接口回传的真实码率标注**，
  输出 `! 源站无无损版本，已降到 320k`。
- 取到的播放直链有时效，脚本每次下载都重新取址，不要缓存 URL。
- `netease` 上翻唱极多，`bilibili` 源是视频搬运；同名热门歌曲建议先 `search` 确认 `id`。
- 单首 FLAC 约 20–40 MB，批量下载前注意磁盘。

## 合规

GD音乐台 聚合各平台受版权保护的内容，官方要求使用其接口时**署名
「GD音乐台 (music.gdstudio.xyz)」**，并明确**禁止商用、禁止二次分发**。
本工具仅供个人试听用途，使用者自行承担合规责任。

## License

MIT
