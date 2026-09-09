# Skill Collection

AI Agent 可复用技能（Skills）合集。

## 已有技能

| 技能 | 说明 |
|---|---|
| `icon-restyle` | 图标风格迁移 / 改色：像素级精确改色，保留 alpha 透明通道与白色前景图形，固定默认风格为浅蓝渐变 + 四周留白 32px。 |
| `nocodb-operations` | 操作自建 / 局域网 NocoDB 实例（REST API）：查看工作区 / Base / 表 / 字段，建表、增删改查记录、上传并挂载附件图片。Windows 兼容的纯 Python CLI（不依赖 curl / jq），实测兼容 NocoDB 2026.08.x；附腾讯文档 → NocoDB 只读迁移方法。 |
| `product-dossier` | 商品资料归档：输入 NocoDB 商品记录（源行号 / 图片），识别商品 → 搜索同款资料与高清图 → 按 7 段式规则撰写文案 → 输出以商品名称命名的文件夹（md 文档 + 图片目录）。 |

## 使用方法

1. 将所需技能目录复制到你的 Agent 技能目录（如 `.user_skills/`）。
2. 按各技能 `SKILL.md` 中的说明触发使用。
