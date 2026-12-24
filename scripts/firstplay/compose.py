# -*- coding: utf-8 -*-
# 한 줄에 하나씩 {"main":png,"frames":[[초,jpg]..],"out":png,"w":폭,"h":높이} 를 받아 '지금 화면 + 조금 전 화면들' 한 장을 만든다
import sys, json, io, base64
from PIL import Image, ImageDraw
for line in sys.stdin:
    try:
        j = json.loads(line); w, h = j['w'], j['h']
        im = Image.open(j['main']).convert('RGB')
        if im.size != (w, h): im = im.resize((w, h), Image.LANCZOS)
        fr = j.get('frames') or []
        if fr:
            if w < h:   # 세로 화면: 오른쪽에 두 줄로
                fw = max(96, w // 3); fh = round(h * fw / w); rows = max(1, h // (fh + 14)); cols = -(-len(fr) // rows)
                O = Image.new('RGB', (w + 10 + cols * (fw + 6), h), (70, 70, 78)); d = ImageDraw.Draw(O)
                pos = [(w + 10 + (k // rows) * (fw + 6), (k % rows) * (fh + 14)) for k in range(len(fr))]
            else:
                fw = min(230, w // max(4, len(fr)) - 6); fh = round(h * fw / w)
                O = Image.new('RGB', (w, h + fh + 22), (70, 70, 78)); d = ImageDraw.Draw(O)
                pos = [(k * (fw + 6), h + 8) for k in range(len(fr))]
            O.paste(im, (0, 0))
            for (t, b), (x, y) in zip(fr, pos):
                O.paste(Image.open(io.BytesIO(base64.b64decode(b))).convert('RGB').resize((fw, fh), Image.BILINEAR), (x, y))
                d.text((x + 2, y + fh + 1), '-%.2fs' % t, fill=(255, 255, 160))
            im = O
        im.save(j['out']); print('ok', flush=True)
    except Exception as e:
        print('err ' + repr(e).replace('\n', ' '), flush=True)
