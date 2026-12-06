# '두 번 연속' BGM 만들기 (2026-12-06, 윷놀이)

1분 남짓한 곡을 같은 곡이 한 번 더 도는 것처럼 늘린다 — 처음부터 다시 트는 대신, 원곡 끝 무렵의 마디(b)에서
앞쪽의 같은 자리 마디(a)로 이어 붙인 wav 를 만든다. 결과 = 인트로 1번 · 본론 2번 · 엔딩 1번.
실제 쓴 값과 검사 결과는 `public/assets/bgm/yut/README.md`.

필요: numpy · scipy · matplotlib(그림만) · ffmpeg. 다운로드 파일은 신뢰 안 함 → 항상 `python -I` 로, wav 는 따로 둔 폴더에서.

1. 측정 — 길이·LUFS·템포·조성·0.5초 음량
   `python -I scripts/bgm_loop/measure.py <wav...>`
2. 이음 후보 — 마디 첫 박 쌍 중 '이음매에서 들리는 변화량'이 그 곡 평소 마디 전환보다 작은 것(pct 낮을수록 매끄럽다)
   `python -I scripts/bgm_loop/rank.py <wav> <measure 의 bpm> 0.5`
   - 셋째 인자 = 되돌리는 거리의 최소 비율(곡 길이 대비). `LMOD=16` 환경변수로 거리를 4마디 배수로 묶을 수 있다
   - pct4/pct8 = 1마디/2마디 창 기준 백분위, dpre/dpost = 앞뒤 2마디가 같은 악절인지(높으면 반복 구간)
3. 렌더 — 박 번호(rank 출력의 beat i, j)로 지정
   `python -I scripts/bgm_loop/render.py <wav> <bpm> <beat_a> <beat_b> <out.wav> [끝 페이드 초]`
   - 거리 = 박 격자 + 이음 앞뒤 12박 국소 위상 차 보정. b 쪽 마디 첫 박 타격 3ms 앞에서 45ms 등전력 크로스페이드
   - 출력 `seam` 줄: 결과 파일에서 다시 잰 이음매 백분위·박 어긋남(ms) — 8ms 이하면 통과로 봤다
   - 원곡 끝이 소리 큰 채로 잘렸으면 끝 페이드를 길게(로비 3초)
4. 인코딩 — ebur128 로 잰 값으로 −16 LUFS 게인 → mp3 128k 44.1k (soxr 리샘플)
5. 게임 쪽 `nx`(곡이 잦아들기 시작하는 지점 = 다음 곡 시작) 를 결과 wav 끝 50ms 음량에서 잰다
