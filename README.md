# Skill Collection

AI Agent 可复用技能（Skills）合集。

## 已有技能

| 技能 | 说明 |
|---|---|
| `icon-restyle` | 图标风格迁移 / 改色：像素级精确改色，保留 alpha 透明通道与白色前景图形，固定默认风格为浅蓝渐变 + 四周留白 32px。 |
| `nocodb-operations` | 操作自建 / 局域网 NocoDB 实例（REST API）：查看工作区 / Base / 表 / 字段，建表、增删改查记录、上传并挂载附件图片。Windows 兼容的纯 Python CLI（不依赖 curl / jq），实测兼容 NocoDB 2026.08.x；附腾讯文档 → NocoDB 只读迁移方法。 |
| `product-dossier` | 商品资料归档：输入 NocoDB 商品记录（源行号 / 图片），识别商品 → 搜索同款资料与高清图 → 按 7 段式规则撰写文案 → 输出以商品名称命名的文件夹（md 文档 + 图片目录）。 |
| `interaction-design-squad` | 把产品需求（一句话或文档）变成可交付、可逐页确认的高保真交互设计交付包：需求分析（页面清单 + 验收标准）→ 设计规范（令牌）→ 设计稿（总览图 / 每页视觉稿 / 状态图 / 弹窗 / 交互文档）→ 需求方确认。单 agent 依次戴需求分析师 / 规范官 / 平台设计师 / 设计负责人四顶角色帽，自带零依赖截图（Chrome/Edge headless + CDP）与交付包门禁校验脚本，产物按「界面库 + 变更快照」双写；只到设计稿与交接材料，不涉及开发实现。 |
| `gd-music-downloader` | 音乐搜索与下载：按歌名 / 歌手 / 专辑搜索并下载音频本体（GD音乐台 music.gdstudio.xyz 公开接口，无需登录），支持 FLAC 无损、断点续传、码率自动降级、批量下载；纯 Python 标准库零依赖，接口与 CDN 均可直连。 |

## 使用方法

1. 将所需技能目录复制到你的 Agent 技能目录（如 `.user_skills/`）。
2. 按各技能 `SKILL.md` 中的说明触发使用。
