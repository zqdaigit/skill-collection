#!/usr/bin/env python3
"""
图标风格迁移 / 改色脚本。

把目标图标 (PNG) 的颜色调整为与参考图一致，或按指定颜色 / 渐变上色。
核心约束（必须严格遵守）：
  1. 保留原始 alpha 透明通道 —— 透明背景 / 半透明抗锯齿边缘不能被破坏。
  2. 白色像素视为前景图形（如白色箭头），一律不改色。
  3. 参考图风格可能是纯色也可能是渐变，auto 模式自动判断。

用法示例：
  # 默认固定风格：浅蓝渐变（左浅右深）+ 四周留白 32px —— 不传样式参数直接出固定风格
  python restyle_icon.py --input target.png --output out.png

  # 从参考图自动提取主色/渐变
  python restyle_icon.py --input target.png --reference ref.png --output out.png

  # 强制纯色
  python restyle_icon.py --input target.png --color #6BDBFF --output out.png

  # 强制渐变（左->右）
  python restyle_icon.py --input target.png --gradient #A8EAFF,#58D6FF --output out.png

  # 关闭留白 / 自定义留白
  python restyle_icon.py --input target.png --output out.png --margin 0
"""
import argparse
import os
import sys
from collections import Counter

from PIL import Image


def load_rgba(path):
    return Image.open(path).convert('RGBA')


def is_foreground(r, g, b, threshold):
    """白色像素视为前景图形（如白色箭头），不改色。"""
    return r > threshold and g > threshold and b > threshold


def sample_colors(img, alpha_threshold=10, white_threshold=235, max_brightness=225):
    """统计非透明且非白色像素的颜色分布。

    max_brightness：排除过浅的"背景/高光"色（亮度接近白色），
    保证主色落在视觉主体上，而不是最浅的填充。
    """
    px = img.load()
    w, h = img.size
    counter = Counter()
    for y in range(h):
        for x in range(w):
            r, g, b, a = px[x, y]
            if a > alpha_threshold and not is_foreground(r, g, b, white_threshold):
                if (r + g + b) / 3 > max_brightness:
                    continue
                counter[(r, g, b)] += 1
    return counter


def dominant_color(img):
    """参考图主色 = 出现频率最高且非过浅的非透明非白色。"""
    counter = sample_colors(img)
    if not counter:
        # 全部都是浅色时退化为不过滤的最频色
        counter = Counter()
        px = img.load()
        w, h = img.size
        for y in range(h):
            for x in range(w):
                r, g, b, a = px[x, y]
                if a > 10 and not is_foreground(r, g, b, 235):
                    counter[(r, g, b)] += 1
    if not counter:
        return None
    return counter.most_common(1)[0][0]


def gradient_from_reference(img):
    """从左/中/右三列平均色推断左->右渐变端点。"""
    px = img.load()
    w, h = img.size
    cols = []
    for xpos in (w // 4, w // 2, 3 * w // 4):
        vals = []
        for y in range(h):
            r, g, b, a = px[xpos, y]
            if a > 10 and not is_foreground(r, g, b, 235):
                vals.append((r, g, b))
        if vals:
            cols.append(tuple(sum(c[i] for c in vals) // len(vals) for i in range(3)))
        else:
            cols.append(None)
    left = next((c for c in cols if c), None)
    right = next((c for c in reversed(cols) if c), None)
    if left is None or right is None:
        return None
    return left, right


def parse_color(s):
    s = s.strip().lstrip('#')
    return (int(s[0:2], 16), int(s[2:4], 16), int(s[4:6], 16))


def restyle(src_img, mode, color, gradient, white_threshold, direction):
    px = src_img.load()
    w, h = src_img.size
    if mode == 'solid':
        for y in range(h):
            for x in range(w):
                r, g, b, a = px[x, y]
                if a > 0 and not is_foreground(r, g, b, white_threshold):
                    px[x, y] = (color[0], color[1], color[2], a)
    elif mode == 'gradient':
        c0, c1 = gradient
        for y in range(h):
            for x in range(w):
                r, g, b, a = px[x, y]
                if a > 0 and not is_foreground(r, g, b, white_threshold):
                    if direction == 'horizontal':
                        t = x / (w - 1) if w > 1 else 0
                    else:
                        t = y / (h - 1) if h > 1 else 0
                    nr = int(c0[0] + (c1[0] - c0[0]) * t)
                    ng = int(c0[1] + (c1[1] - c0[1]) * t)
                    nb = int(c0[2] + (c1[2] - c0[2]) * t)
                    px[x, y] = (nr, ng, nb, a)
    return src_img


def apply_margin(img, margin):
    """内容等比缩放并居中，四周留白 margin 像素。"""
    w, h = img.size
    bbox = img.getbbox()
    if bbox is None:
        return img
    content = img.crop(bbox)
    cw, ch = content.size
    target = min(w, h) - 2 * margin
    if target < 1:
        return img
    scale = target / max(cw, ch)
    nw, nh = max(1, round(cw * scale)), max(1, round(ch * scale))
    content = content.resize((nw, nh), Image.LANCZOS)
    canvas = Image.new('RGBA', (w, h), (0, 0, 0, 0))
    canvas.paste(content, ((w - nw) // 2, (h - nh) // 2), content)
    return canvas


def main():
    ap = argparse.ArgumentParser(description='图标风格迁移/改色：保留透明通道与白色前景')
    ap.add_argument('--input', required=True, help='目标图标 PNG 路径')
    ap.add_argument('--reference', default=None, help='参考图路径，自动提取主色/渐变')
    ap.add_argument('--output', required=True, help='输出 PNG 路径')
    ap.add_argument('--mode', choices=['auto', 'solid', 'gradient'], default='auto')
    ap.add_argument('--color', default=None, help='直接指定纯色，如 #6BDBFF')
    ap.add_argument('--gradient', default=None, help='直接指定渐变，如 #A8EAFF,#58D6FF')
    ap.add_argument('--direction', choices=['horizontal', 'vertical'], default='horizontal')
    ap.add_argument('--white-threshold', type=int, default=235, help='大于该阈值视为白色前景')
    ap.add_argument('--margin', type=int, default=32, help='四周留白像素（内容缩放居中），固定风格默认 32')
    args = ap.parse_args()

    src = load_rgba(args.input)
    mode, color, gradient = args.mode, None, None

    # 固定默认风格：浅蓝渐变（左浅右深）+ 四周留白 32px
    FIXED_STYLE_GRADIENT = ((168, 234, 255), (88, 214, 255))  # #A8EAFF -> #58D6FF

    if args.color:
        color = parse_color(args.color)
        mode = 'solid'
    elif args.gradient:
        parts = [parse_color(c) for c in args.gradient.split(',')]
        if len(parts) == 2:
            gradient = (parts[0], parts[1])
            mode = 'gradient'
    elif args.reference:
        ref = load_rgba(args.reference)
        dc = dominant_color(ref)
        grad = gradient_from_reference(ref)
        if mode == 'solid' and dc:
            color = dc
        elif mode == 'gradient' and grad:
            gradient = grad
        else:  # auto：有渐变用渐变，否则用主色
            if grad:
                gradient = grad
                mode = 'gradient'
            elif dc:
                color = dc
                mode = 'solid'
    else:
        # 未指定任何样式参数 -> 直接套用固定默认风格（浅蓝渐变 + 留白 32）
        gradient = FIXED_STYLE_GRADIENT
        mode = 'gradient'

    if mode == 'solid' and color is None:
        print('错误：无法确定主色', file=sys.stderr)
        sys.exit(1)
    if mode == 'gradient' and gradient is None:
        print('错误：无法确定渐变', file=sys.stderr)
        sys.exit(1)

    out_img = restyle(src, mode, color, gradient, args.white_threshold, args.direction)
    if args.margin:
        out_img = apply_margin(out_img, args.margin)

    out_path = os.path.abspath(args.output)
    os.makedirs(os.path.dirname(out_path), exist_ok=True)
    out_img.save(out_path, 'PNG')

    bbox = out_img.getbbox()
    print(f'mode={mode}')
    if color:
        print(f'color=#{color[0]:02X}{color[1]:02X}{color[2]:02X}')
    if gradient:
        print(f'gradient=#{gradient[0][0]:02X}{gradient[0][1]:02X}{gradient[0][2]:02X}->'
              f'#{gradient[1][0]:02X}{gradient[1][1]:02X}{gradient[1][2]:02X}')
    print(f'size={out_img.size[0]}x{out_img.size[1]} content_bbox={bbox} margin={args.margin}')
    print(f'saved={out_path}')


if __name__ == '__main__':
    main()
