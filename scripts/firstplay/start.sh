#!/bin/bash
# bash scripts/firstplay/start.sh <이름> <칸> <폭x높이> <주소> [언어] [저장 JSON]
#   예) bash scripts/firstplay/start.sh ludo1 fpa 360x640 /games/ludo/ ko
#   그 칸의 브라우저(host.mjs)가 떠 있어야 한다. 주소가 / 로 시작하면 실제 사이트(BASE=http://127.0.0.1:8080 으로 바꿀 수 있다)
WHO="$1" SLOT="$2" VP="$3" U="${4//\//|}" L="${5-ko}" SAVE="$6" node "$(cygpath -m "$(dirname "$0")")/open.mjs"
