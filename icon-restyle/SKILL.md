---
name: icon-restyle
description: 图标风格迁移/改色。当用户提供一个图标（PNG）并要求输出"固定风格/统一风格"的图标，或要求调整颜色为某参考图一致、指定纯色/渐变风格（如"改成参考图那种浅蓝色""做成左浅右深的渐变""四周留白大一点"）时使用。当前已固化为一个默认风格：浅蓝渐变（左浅右深）+ 保留透明背景 + 保留白色前景图形 + 四周留白 32px——用户给图即可直接套用，无需传参数。核心能力：像素级精确改色、完整保留 alpha 透明通道、白色前景保护、四周留白控制。适用于扁平风格 UI 图标/功能图标/Logo。触发词：图标改色、换色、固定风格、统一风格、风格迁移、改成XX颜色、保留透明、留白。
---

# Icon Restyle（图标风格迁移 / 改色）

把目标图标 (PNG) 统一成固定风格：**浅蓝渐变（左浅右深）+ 透明背景 + 白色前景保留 + 四周留白 32px**。

## 固定默认风格（默认直接套用，无需传参）

| 维度 | 固定值 |
|---|---|
| 颜色 | 水平渐变 `#A8EAFF`（左浅）→ `#58D6FF`（右深）浅天蓝 |
| 透明背景 | 完整保留原图 alpha 透明通道 |
| 白色前景 | 白色像素（RGB 均 >235）视为前景图形，不改色 |
| 四周留白 | 32px（内容等比缩放居中，画布 256×256 → 内容 192×192） |

## 核心约束（不可违反）

1. **保留 alpha 透明通道**：必须用像素级脚本处理（`scripts/restyle_icon.py`），不要用 AI 图片生成/编辑工具——那会丢失透明背景、破坏抗锯齿边缘。
2. **白色像素视为前景图形**（如白色箭头）：默认 RGB 均 >235 的像素不改色；`--white-threshold` 可调整。
3. **固定风格优先**：用户给图时，默认直接套用上面固定风格，不要擅自换成其他颜色/渐变。

## 工作流

1. **读图**：用 `Read` 查看目标图标，确认透明背景、白色前景的位置。
2. **运行脚本**：默认命令即出固定风格（见下）。
3. **验证**：用 `Read` 查看输出，确认渐变、白色前景、透明/留白符合固定风格。必要时用脚本输出的 `content_bbox` 核对留白（应为 `(32, 32, 224, 224)`）。
4. **交付**：通过 `present_files` 交付输出 PNG。

## 脚本用法

脚本：`scripts/restyle_icon.py`（依赖 Pillow，`pip install Pillow`）。

```bash
# 默认固定风格：浅蓝渐变 + 留白 32（不传任何样式参数）
python scripts/restyle_icon.py --input target.png --output out.png

# 从参考图自动提取（有渐变用渐变，否则用主色）
python scripts/restyle_icon.py --input target.png --reference ref.png --output out.png

# 强制纯色（从参考图提取主色）
python scripts/restyle_icon.py --input target.png --reference ref.png --mode solid --output out.png

# 手动指定纯色
python scripts/restyle_icon.py --input target.png --color "#6BDBFF" --output out.png

# 手动指定左->右渐变
python scripts/restyle_icon.py --input target.png --gradient "#A8EAFF,#58D6FF" --output out.png

# 关闭留白 / 自定义留白
python scripts/restyle_icon.py --input target.png --output out.png --margin 0
```

其他参数：
- `--direction horizontal|vertical`：渐变方向，默认 horizontal（左→右）。
- `--white-threshold 235`：RGB 均大于该阈值视为白色前景，不改色。
- `--mode auto|solid|gradient`：默认 auto；不给参考图时恒为固定渐变风格。

## 说明与经验

- **主色提取**：参考图里过浅的高光/背景色（平均亮度 >225）会被跳过，优先取视觉主体色（如 `#6BDBFF` 而非 `#C7F1FF`）。
- **auto 模式渐变**：从左/中/右三列平均色推断左→右渐变端点，忠实参考图；若参考图渐变很微妙、用户想要更明显的渐变，改用 `--gradient` 手动指定。
- **留白**：`--margin N` 把内容等比缩放到 `min(宽,高)-2N` 后居中，四周留白精确 N px。固定风格 N=32。
- **尺寸**：输出保持输入尺寸（默认 256×256）；如需改尺寸，先 `--margin` 处理，再视需要用 Pillow 重采样。
- **风格扩展**：当前只有这一套固定风格；未来用户若提出新风格，在脚本中新增固定风格常量并在 SKILL.md 说明选择逻辑即可。
