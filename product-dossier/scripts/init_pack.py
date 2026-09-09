# -*- coding: utf-8 -*-
"""初始化商品资料归档文件夹。
用法: python init_pack.py "商品名称" [输出目录]
默认输出目录为当前工作目录。
"""
import os
import sys


def main():
    if len(sys.argv) < 2 or not sys.argv[1].strip():
        print("用法: python init_pack.py \"商品名称\" [输出目录]")
        sys.exit(1)

    name = sys.argv[1].strip()
    # 输出目录规范：商品名称不带括号及括号内信息
    clean = name.split("（")[0].split("(")[0].split("[")[0].split("【")[0].strip()
    if not clean:
        clean = name

    out_dir = sys.argv[2] if len(sys.argv) > 2 and sys.argv[2].strip() else os.getcwd()
    pack_dir = os.path.join(out_dir, clean)
    img_dir = os.path.join(pack_dir, "图片")

    os.makedirs(img_dir, exist_ok=True)
    print(f"已创建: {pack_dir}")
    print(f"已创建: {img_dir}")
    print(f"下一步: 下载图片到「图片/」，写 {clean}.md 到 {pack_dir}/")


if __name__ == "__main__":
    main()
