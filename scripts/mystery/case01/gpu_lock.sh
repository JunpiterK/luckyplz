#!/usr/bin/env bash
# Blender 는 한 번에 한 대만(GTX 1660 6GB). Blender 를 띄우는 명령은 전부 이 잠금을 거친다.
#   bash scripts/mystery/case01/gpu_lock.sh <명령…>      예) bash gpu_lock.sh python render.py --only r10
# 잠금 폴더를 30초마다 건드린다. 3분 넘게 안 건드려진 잠금은 주인이 죽은 것으로 보고 걷는다.
LOCK="${TMPDIR:-/tmp}/mys_gpu.lock"
while ! mkdir "$LOCK" 2>/dev/null; do
  if [ -n "$(find "$LOCK" -maxdepth 0 -mmin +3 2>/dev/null)" ]; then rmdir "$LOCK" 2>/dev/null; continue; fi
  sleep 5
done
( while kill -0 $$ 2>/dev/null; do touch "$LOCK" 2>/dev/null; sleep 30; done ) &
TOUCHER=$!
trap 'kill $TOUCHER 2>/dev/null; rmdir "$LOCK" 2>/dev/null' EXIT
"$@"
