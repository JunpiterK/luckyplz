# 카붐문 시험판 대포 그림

균형포(0)·중포(1)의 몸과 포신. 원본은 `cannon_scene.py` 하나, 게임 자산은 `../game/assets/lab/`(cannonA.webp · cannonN.webp · cannon.json).

```
C:/tools/blender-4.2.5-windows-x64/blender.exe -b -P scripts/kaboomoon/lab/cannon_scene.py -- --spp 192 --scale 2   # 약 2~8분, 결과는 %TEMP%/kbm_lab_art
python scripts/kaboomoon/lab/cannon_bake.py                                                                       # 아틀라스 · JSON · 점검판
```

시험은 `--kind 0 --part body --pass A --spp 24 --scale 1`. 점검판만 다시: `cannon_bake.py --sheets-only`.
화면 자리(`FACE`)와 칸(`CELL`)은 두 파일에 같은 값으로 있다. 하나를 고치면 같이 고친다.
네온의 단면 밝기는 `cannon_scene.py` 의 `TUBE`, 둘레 빛무리는 `cannon_bake.py` 의 `HALO`(다시 렌더하지 않고 바꿀 수 있다). `face` = [가운데 x, y, 가로, 세로](u) — 게임은 이 값을 읽는다. LED 눈 높이 권장: 균형포 16u, 중포 14u.
