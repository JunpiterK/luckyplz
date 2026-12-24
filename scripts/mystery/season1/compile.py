#!/usr/bin/env python
"""시즌 1 대본(ep1.txt …)과 meta.json·art.json 을 한 JSON 으로 엮는다. build.py 가 부른다.

    python scripts/mystery/season1/compile.py            # 문법 검사 + 화별 글자·말풍선 수
    python scripts/mystery/season1/compile.py --dump 2   # 2화의 명령 목록

대본 문법
    #key 값                       화의 머리(ep·title·accent·start)
    [이름]                        장면 표식(이어 하기 지점)
    이름.표정: 한국어 | English    말풍선. 표정 off = 화면 밖 목소리
    * 한국어 | English            서술
    @명령 …                       연출. @choice·@all·@look·@inspect 는 뒤따르는 '- ' 항목과 들여쓴 줄을 가진다
    @see 한국어 | English          방금 띄운 소품에 적힌 글(화면에 겹쳐 적지 않는다). 누르면 넘어간다
    @pick 꼬리표 [뺄 것,…] [물음]   수첩에서 고르기   @push 자리 ms   카메라를 천천히 밀어 넣는다
    @witness                      조수(보는 사람)의 화면 시계를 벽시계 옆에 나란히 세운다
    @mark 이름 n 자리 | ko | en | 귀띔 ko | hint en   뒤따르는 명령 n 개 동안 '숨은 흔적'이 화면에 있다(다시 보기의 빨간 연필).
                                  자리: box 말 상자 · prop 소품 · hud 윗줄 시계 · staff 오른손 오선 · star 별 · face:<인물>
    @star on|gone|back            달 옆의 별: 있다 · 달 뒤에 있다 · 툭 튀어나온다
    @ask … @endask                세 칸 답. '?' 칸 이름, '+' 정답, '-' 오답 :: 이름.표정: 반응
"""
import json
import re
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
WHO = {'봄': 'bom', '정각': 'jg', '피': 'pi', '회장': 'ch', '은하': 'eh', '연': 'yeon', '차': 'cha', '셰프': 'chef', '주': 'ju'}
PLAIN = {'bg', 'cam', 'off', 'prop', 'tag', 'sfx', 'music', 'wait', 'toy', 'stamp', 'clock', 'cut', 'hold', 'sync', 'hook',
         'clack', 'staves', 'clockon', 'title', 'stamps', 'end', 'endtoy', 'push', 'witness', 'star'}
TIMED = ('clock', 'cut', 'hold', 'sync', 'hook')
KO_MAX, EN_MAX = 46, 104


class Err(Exception):
    pass


def two(s, where):
    if ' | ' not in s:
        raise Err(f'{where}: 한국어 | English 두 말이 필요하다 — {s!r}')
    ko, en = s.split(' | ', 1)
    return ko.strip(), en.strip()


def secs(t):
    m = re.fullmatch(r'(\d+):(\d\d):(\d\d)', t)
    if not m:
        raise Err(f'시각 형식이 아니다: {t}')
    h, mi, s = map(int, m.groups())
    v = h * 3600 + mi * 60 + s
    return v + 86400 if h < 12 else v          # 0시 이후는 이튿날


def say(line, where):
    m = re.match(r'(\S+?)\.(\w+): (.+)$', line)
    if not m or m.group(1) not in WHO:
        return None
    ko, en = two(m.group(3), where)
    if len(ko) > KO_MAX or len(en) > EN_MAX:
        raise Err(f'{where}: 너무 길다(ko {len(ko)} · en {len(en)}) — {ko}')
    return {'op': 'say', 'who': WHO[m.group(1)], 'ex': m.group(2), 'ko': ko, 'en': en}


def parse(path):
    raw = path.read_text(encoding='utf-8').splitlines()
    lines = [(i + 1, l.rstrip()) for i, l in enumerate(raw) if l.strip() and not l.lstrip().startswith('//')]
    head, k = {}, 0
    while k < len(lines) and lines[k][1].startswith('#'):
        key, _, val = lines[k][1][1:].partition(' ')
        head[key] = val.strip()
        k += 1

    def block(i, indent):
        """indent 칸 들여쓴 줄들을 명령 목록으로. (목록, 다음 줄 번호)"""
        ops = []
        while i < len(lines):
            no, l = lines[i]
            ind = len(l) - len(l.lstrip())
            if ind < indent:
                break
            if ind > indent:
                raise Err(f'{path.name}:{no}: 들여쓰기가 맞지 않는다')
            t, where = l.strip(), f'{path.name}:{no}'
            if t.startswith('- ') and indent:
                break
            if t.startswith('['):
                ops.append({'op': 'scene', 'id': t.strip('[]')})
                i += 1
                continue
            if t.startswith('* '):
                ko, en = two(t[2:], where)
                if len(ko) > KO_MAX or len(en) > EN_MAX:
                    raise Err(f'{where}: 너무 길다(ko {len(ko)} · en {len(en)}) — {ko}')
                ops.append({'op': 'nar', 'ko': ko, 'en': en})
                i += 1
                continue
            if t.startswith('@'):
                cmd, _, rest = t[1:].partition(' ')
                rest = rest.strip()
                if cmd in ('choice', 'all', 'look', 'inspect'):
                    o = {'op': cmd, 'items': []}
                    if rest:
                        o['id'] = rest
                    i += 1
                    while i < len(lines):
                        no2, l2 = lines[i]
                        ind2 = len(l2) - len(l2.lstrip())
                        if ind2 != indent or not l2.strip().startswith('- '):
                            break
                        body = l2.strip()[2:]
                        it = {}
                        if cmd in ('look', 'inspect'):
                            m = re.match(r'(\w+) (?:[\d.]+ [\d.]+ )?(.+)$', body)
                            it['k'], body = m.group(1), m.group(2)
                        it['ko'], it['en'] = two(body, f'{path.name}:{no2}')
                        it['ops'], i = block(i + 1, indent + 2)
                        o['items'].append(it)
                    if not o['items']:
                        raise Err(f'{where}: @{cmd} 에 항목이 없다')
                    if i < len(lines) and lines[i][1].strip() in ('@endall', '@endlook', '@endchoice'):
                        i += 1
                    ops.append(o)
                    continue
                if cmd == 'ask':
                    o = {'op': 'ask', 'slots': []}
                    i += 1
                    while i < len(lines) and lines[i][1].strip() != '@endask':
                        no2, l2 = lines[i]
                        t2, w2 = l2.strip(), f'{path.name}:{no2}'
                        if t2.startswith('? '):
                            ko, en = two(t2[2:], w2)
                            o['slots'].append({'ko': ko, 'en': en, 'opts': []})
                        elif t2.startswith('+ '):
                            ko, en = two(t2[2:], w2)
                            o['slots'][-1]['opts'].append({'ko': ko, 'en': en, 'ok': 1})
                        elif t2.startswith('- '):
                            a, sep, b = t2[2:].partition(' :: ')
                            if not sep:
                                raise Err(f'{w2}: 오답에 반응(::)이 없다')
                            ko, en = two(a, w2)
                            r = say(b, w2)
                            if not r:
                                raise Err(f'{w2}: 반응을 읽지 못했다 — {b}')
                            o['slots'][-1]['opts'].append({'ko': ko, 'en': en, 're': r})
                        else:
                            raise Err(f'{w2}: @ask 안에서 모르는 줄 — {t2}')
                        i += 1
                    i += 1
                    for s in o['slots']:
                        if sum(1 for x in s['opts'] if x.get('ok')) != 1 or len(s['opts']) != 4:
                            raise Err(f'{where}: 칸 {s["ko"]} 은 보기 4개·정답 1개여야 한다')
                    ops.append(o)
                    continue
                if cmd in ('big', 'see'):      # see: 소품에 적힌 글 — 화면에는 겹쳐 적지 않고 지난 말·읽어 주기에만 남긴다
                    ko, en = two(rest, where)
                    ops.append({'op': cmd, 'ko': ko, 'en': en})
                elif cmd == 'pick':            # @pick 정답 [빼고 보일 꼬리표,…] [물음 | question]
                    a = rest.split(' ', 2)
                    o = {'op': 'pick', 'a': a[:1]}
                    if len(a) > 1:
                        o['no'] = a[1].split(',')
                    if len(a) > 2:
                        o['ko'], o['en'] = two(a[2], where)
                    ops.append(o)
                elif cmd == 'slip':
                    a, _, b = rest.partition(' ')
                    o = {'op': 'slip', 'k': a}
                    if b:
                        o['ko'], o['en'] = two(b, where)
                    ops.append(o)
                elif cmd == 'mark':
                    a = [x.strip() for x in rest.split(' | ')]
                    m = re.match(r'(\w+) (\d+) (box|prop|hud|staff|star|face:\w+)$', a[0])
                    if len(a) != 5 or not m:
                        raise Err(f'{where}: @mark 이름 n 자리 | ko | en | 귀띔 | hint — {rest}')
                    if len(a[1]) > 34 or len(a[2]) > 76:
                        raise Err(f'{where}: 흔적 글이 길다(ko {len(a[1])} · en {len(a[2])})')
                    ops.append({'op': 'mark', 'id': m.group(1), 'k': int(m.group(2)), 'at': m.group(3), 'ko': a[1], 'en': a[2], 'h': a[3:5]})
                elif cmd in PLAIN:
                    if cmd != 'endtoy':
                        o = {'op': cmd}
                        if rest:
                            o['a'] = rest.split()
                        if cmd in TIMED:
                            o['t'] = secs(o['a'][0])
                        ops.append(o)
                else:
                    raise Err(f'{where}: 모르는 명령 @{cmd}')
                i += 1
                continue
            s = say(t, where)
            if not s:
                raise Err(f'{where}: 모르는 줄 — {t}')
            ops.append(s)
            i += 1
        return ops, i

    ops, i = block(k, 0)
    if i != len(lines):
        raise Err(f'{path.name}:{lines[i][0]}: 여기서 멈췄다 — {lines[i][1]}')
    # 시각 명령마다 '다음 시각 명령 1초 전'을 상한으로 단다(화면 시계가 다음 사건을 앞지르지 않게)
    ko, en = two(head['title'], path.name)
    ep = {'n': int(head['ep']), 'ko': ko, 'en': en, 'accent': head['accent'], 'start': secs(head['start']), 'ops': ops}
    prev = ep
    for o in ops:
        if o['op'] == 'toy' and o['a'][0] == 'pull':      # 6화: 화면 시계를 진짜 시각으로 되돌린다 → 여기서 시간 축이 바뀐다
            o['t'] = secs('23:51:43')
            prev = o
            continue
        if o['op'] in TIMED:
            if o['t'] < prev.get('t', prev.get('start', 0)):
                raise Err(f'{path.name}: 시각이 거꾸로 간다 — {o}')
            prev['cap'] = o['t'] - 1
            prev = o
    return ep


def walk(ops):
    for o in ops:
        yield o
        for it in o.get('items', []):
            yield from walk(it['ops'])


def load():
    meta = json.loads((HERE / 'meta.json').read_text(encoding='utf-8'))
    art_f = HERE / 'art.json'
    art = json.loads(art_f.read_text(encoding='utf-8')) if art_f.exists() else {}
    eps = [parse(f) for f in sorted(HERE.glob('ep*.txt'))]
    # 참조 검사: 표정·배경·꼬리표·소품이 meta 에 있어야 한다
    bad = []
    for ep in eps:
        for o in walk(ep['ops']):
            if o['op'] == 'say' and o['ex'] != 'off' and o['ex'] not in meta['who'][o['who']]['ex']:
                bad.append(f'{ep["n"]}화 표정 없음 {o["who"]}.{o["ex"]}')
            if o['op'] == 'bg' and o['a'][0] != 'black' and o['a'][0] not in meta['bg']:
                bad.append(f'{ep["n"]}화 배경 없음 {o["a"][0]}')
            if o['op'] in ('tag', 'pick'):
                bad += [f'{ep["n"]}화 꼬리표 없음 {x}' for x in o['a'][:1] + o.get('no', []) if x not in meta['tag']]
            if o['op'] == 'prop' and o['a'][0] != 'off' and o['a'][0] not in meta['prop']:
                bad.append(f'{ep["n"]}화 소품 없음 {o["a"][0]}')
            if o['op'] == 'ask':
                for s in o['slots']:
                    for x in s['opts']:
                        r = x.get('re')
                        if r and r['ex'] != 'off' and r['ex'] not in meta['who'][r['who']]['ex']:
                            bad.append(f'{ep["n"]}화 표정 없음 {r["who"]}.{r["ex"]}')
    if bad:
        raise Err('\n'.join(sorted(set(bad))))
    return {'meta': meta, 'eps': eps, 'art': art}


def main():
    if '--dump' in sys.argv:
        n = int(sys.argv[sys.argv.index('--dump') + 1])
        for o in parse(HERE / f'ep{n}.txt')['ops']:
            print(json.dumps(o, ensure_ascii=False))
        return 0
    try:
        d = load()
    except Err as e:
        print(e)
        return 1
    for ep in d['eps']:
        w = list(walk(ep['ops']))
        n = [o for o in w if o['op'] in ('say', 'nar')]
        print(f'{ep["n"]}화 {ep["ko"]}: 말풍선 {len(n)} · 한국어 {sum(len(o["ko"]) for o in n)}자 · 장난감 {sum(o["op"] == "toy" for o in w)} · 고르기 {sum(o["op"] in ("choice", "ask", "look", "inspect", "all", "pick") for o in w)}')
    print(f'합계 {len(json.dumps(d, ensure_ascii=False)) // 1024}KB')
    return 0


if __name__ == '__main__':
    sys.exit(main())
