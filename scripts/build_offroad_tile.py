# -*- coding: utf-8 -*-
"""흙길 점프 원화로 홈 타일과 반응형 축소판을 만든다."""
import argparse

from build_tiles import build


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--preview", metavar="FILE", help="미리보기 이미지만 저장")
    args = parser.parse_args()
    build("offroad", preview=args.preview)
