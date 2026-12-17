#!/usr/bin/env python3
"""라이브 퀴즈 '트렌드·IT' 문항을 원본(scripts/quizbank/)에서 문제 은행으로 넣는다.

원본 (손으로 고치는 곳은 여기뿐):
  scripts/quizbank/trend-<lang>.json   그 언어권 유행 문항   [{topic,difficulty,q,o,h,source,reviewed}]
  scripts/quizbank/global.trend.json   세계 공통 유행(영어)  [{key,kind:'trend',topic,difficulty,source,reviewed,q,o,h}]
  scripts/quizbank/global.tech.json    세계 공통 IT·AI(영어) [{key,kind:'tech',topic:'tech',...}]
                                       "event":false 를 단 문항은 행사 은행에 넣지 않는다(유행이 아닌 상식 — 주제 은행 IT·AI 분류에만)
  scripts/quizbank/global-<lang>.json  세계 공통 번역        {key:{q,o,h}}   (ko ja es pt zh)
  · 보기 4개, 정답은 항상 o[0] — 섞기는 방을 만들 때 게임이 한다

은행에 쓰는 것 (이 두 분류는 이 스크립트만 쓴다 — 은행 JSON 에서 직접 고치지 말 것):
  public/games/quiz/bank/event/<lang>.json   cat 'trend' 전부  = 그 언어권 + 세계 공통(trend·tech)
  public/games/quiz/bank/<lang>.json         cat 'trend' = 그 언어권 + 세계 유행 · cat 'tech' = IT·AI

사용:
  python scripts/quiz-bank-build.py            은행 다시 쓰기
  python scripts/quiz-bank-build.py --check    은행이 원본과 같은지만 본다(다르면 종료 코드 1)
  python scripts/quiz-bank-build.py --lint F   원본 파일 하나 형식 검사(작성 중에 쓴다)
그 뒤 python scripts/validate-quiz-banks.py · node --test scripts/quiz-event-mix.test.mjs
"""
import collections, json, pathlib, re, sys
from datetime import date

ROOT = pathlib.Path(__file__).resolve().parent.parent
SRC = ROOT / 'scripts' / 'quizbank'
BANK = ROOT / 'public' / 'games' / 'quiz' / 'bank'
EVENT_LANGS = ['ko', 'en', 'ja', 'es', 'pt', 'zh']
TOPIC_LANGS = ['ko', 'en', 'ja', 'es', 'pt']
GLOBAL_FILES = ['global.trend.json', 'global.tech.json']
TOPICS = {'slang', 'meme', 'food', 'life', 'music', 'screen', 'sports', 'tech', 'world'}
CJK = {'ko', 'ja', 'zh'}
# 은행 검사기의 상한은 질문 120자·보기 40자. 화면에서 읽기 좋은 길이는 그보다 짧다.
SOFT = {True: (70, 22, 90), False: (120, 36, 150)}   # CJK 여부 → (질문, 보기, 해설)


def load(path):
    return json.loads(path.read_text(encoding='utf-8'))


def text_errors(tag, x, lang):
    errs = []
    q, o, h = x.get('q'), x.get('o'), x.get('h')
    if not isinstance(q, str) or not q.strip():
        errs.append(f'{tag} empty q')
    if not isinstance(h, str) or not h.strip():
        errs.append(f'{tag} empty h')
    if not isinstance(o, list) or len(o) != 4 or any(not isinstance(v, str) or not v.strip() for v in o):
        errs.append(f'{tag} needs exactly 4 text options')
        return errs
    if len({v.strip().lower() for v in o}) != 4:
        errs.append(f'{tag} duplicate options {o}')
    if re.fullmatch(r'(O|X|True|False|Verdadero|Verdadeiro|Falso)', o[0]):
        errs.append(f'{tag} option looks like OX')
    ql, ol, hl = SOFT[lang in CJK]
    if isinstance(q, str) and len(q) > ql:
        errs.append(f'{tag} q too long ({len(q)} > {ql})')
    if max(len(v) for v in o) > ol:
        errs.append(f'{tag} option too long ({max(len(v) for v in o)} > {ol})')
    if isinstance(h, str) and len(h) > hl:
        errs.append(f'{tag} h too long ({len(h)} > {hl})')
    return errs


def meta_errors(tag, x, kinds=None):
    errs = []
    if x.get('topic') not in TOPICS:
        errs.append(f'{tag} unknown topic {x.get("topic")!r} (one of {sorted(TOPICS)})')
    if x.get('difficulty') not in (1, 2, 3) or type(x.get('difficulty')) is not int:
        errs.append(f'{tag} difficulty must be 1, 2 or 3')
    if not re.fullmatch(r'https://[^/\s]+/\S+', str(x.get('source', ''))):
        errs.append(f'{tag} source must be one https URL with a path')
    try:
        if date.fromisoformat(x.get('reviewed', '')).isoformat() != x['reviewed']:
            raise ValueError
    except (TypeError, ValueError):
        errs.append(f'{tag} reviewed must be YYYY-MM-DD')
    if kinds is not None:
        if x.get('kind') not in kinds:
            errs.append(f'{tag} kind must be one of {sorted(kinds)}')
        elif (x['kind'] == 'tech') != (x.get('topic') == 'tech'):
            errs.append(f'{tag} kind tech <-> topic tech')
        if not re.fullmatch(r'[a-z0-9][a-z0-9-]{2,40}', str(x.get('key', ''))):
            errs.append(f'{tag} key must be a short kebab-case id')
    return errs


def lint_local(path, lang):
    data, errs, seen, good = load(path), [], {}, []
    allowed = {'topic', 'difficulty', 'q', 'o', 'h', 'source', 'reviewed'}
    if not isinstance(data, list):
        return [], [f'{path.name} must be a JSON list']
    for i, x in enumerate(data):
        tag = f'{path.name}#{i + 1}'
        if not isinstance(x, dict) or set(x) != allowed:
            errs.append(f'{tag} keys must be exactly {sorted(allowed)}')
            continue
        e = meta_errors(tag, x) + text_errors(tag, x, lang)
        errs += e
        if e:
            continue
        good.append(x)
        k = re.sub(r'\s+', ' ', x['q'].strip().lower())
        if k in seen:
            errs.append(f'{tag} duplicate of #{seen[k]}')
        seen[k] = i + 1
    for stage in (1, 2, 3):
        topics = collections.Counter(x['topic'] for x in good if x['difficulty'] == stage)
        if not topics['slang'] or len(topics) < 2:
            errs.append(f'{path.name} difficulty {stage} needs slang and at least one other topic')
    return good, errs


def lint_global(path, seen=None):
    data, errs, seen, good = load(path), [], set() if seen is None else seen, []
    kind = path.name.split('.')[1]
    allowed = {'key', 'kind', 'topic', 'difficulty', 'q', 'o', 'h', 'source', 'reviewed'}
    if not isinstance(data, list):
        return [], [f'{path.name} must be a JSON list']
    for i, x in enumerate(data):
        tag = f'{path.name}#{i + 1}({x.get("key") if isinstance(x, dict) else "?"})'
        if not isinstance(x, dict) or set(x) - {'event'} != allowed or x.get('event', False) is not False:
            errs.append(f'{tag} keys must be exactly {sorted(allowed)} (plus optional "event": false)')
            continue
        e = meta_errors(tag, x, {kind}) + text_errors(tag, x, 'en')
        errs += e
        if e:
            continue
        if x['key'] in seen:
            errs.append(f'{tag} duplicate key')
            continue
        seen.add(x['key'])
        good.append(x)
    return good, errs


def lint_translation(path, lang, base):
    data, errs, good = load(path), [], {}
    keys = [x['key'] for x in base]
    if not isinstance(data, dict):
        return {}, [f'{path.name} must be a JSON object keyed by the global keys']
    for k in keys:
        if k not in data:
            errs.append(f'{path.name} missing {k}')
            continue
        if not isinstance(data[k], dict) or set(data[k]) != {'q', 'o', 'h'}:
            errs.append(f'{path.name}:{k} keys must be q, o, h')
            continue
        e = text_errors(f'{path.name}:{k}', data[k], lang)
        errs += e
        if not e:
            good[k] = data[k]
    for k in data:
        if k not in keys:
            errs.append(f'{path.name} unknown key {k}')
    return good, errs


def load_global():
    base, errs, seen = [], [], set()
    for name in GLOBAL_FILES:
        data, e = lint_global(SRC / name, seen)
        base += data
        errs += e
    return base, errs


def lint_file(path):
    name = path.name
    if name in GLOBAL_FILES:
        return lint_global(path)[1]
    m = re.fullmatch(r'global-(\w+)\.json', name)
    if m:
        return lint_translation(path, m.group(1), load_global()[0])[1]
    m = re.fullmatch(r'trend-(\w+)\.json', name)
    if m:
        return lint_local(path, m.group(1))[1]
    return [f'{name}: not a quizbank source file']


def sources():
    """언어별 (행사 은행 trend 목록, 주제 은행 trend 목록, 주제 은행 tech 목록) 과 오류."""
    errs = []
    base, e = load_global()
    errs += e
    out = {}
    for lang in EVENT_LANGS:
        local, e = lint_local(SRC / f'trend-{lang}.json', lang)
        errs += e
        if lang == 'en':
            tr = {x['key']: x for x in base}
        else:
            tr, e = lint_translation(SRC / f'global-{lang}.json', lang, base)
            errs += e
        event, trend, tech = [], [], []
        for x in local:
            event.append({'cat': 'trend', 'difficulty': x['difficulty'], 'topic': x['topic'], 'q': x['q'], 'o': x['o'], 'c': 0,
                          'h': x['h'], 'source': x['source'], 'reviewed': x['reviewed']})
            trend.append({'cat': 'trend', 'q': x['q'], 'o': x['o'], 'c': 0, 'h': x['h']})
        for g in base:
            t = tr.get(g['key'])
            if not t:
                continue
            if g.get('event', True):
                event.append({'cat': 'trend', 'difficulty': g['difficulty'], 'topic': g['topic'], 'q': t['q'], 'o': t['o'], 'c': 0,
                              'h': t['h'], 'source': g['source'], 'reviewed': g['reviewed']})
            (tech if g['kind'] == 'tech' else trend).append({'cat': g['kind'], 'q': t['q'], 'o': t['o'], 'c': 0, 'h': t['h']})
        qs = collections.Counter(re.sub(r'\s+', ' ', x['q'].strip().lower()) for x in event)
        errs += [f'{lang}: same question in local and global: {q}' for q, n in qs.items() if n > 1]
        out[lang] = (event, trend, tech)
    return out, errs


def dump(items, lines):
    """은행 파일의 기존 모양 그대로: 행사 은행은 한 줄에 한 문항, 주제 은행은 통째로 한 줄."""
    compact = dict(ensure_ascii=False, separators=(',', ':'))
    if lines:
        return '[\n' + ',\n'.join('  ' + json.dumps(x, **compact) for x in items) + '\n]\n'
    return json.dumps(items, **compact)


def main():
    args = sys.argv[1:]
    if args[:1] == ['--lint']:
        bad = 0
        for f in args[1:]:
            errs = lint_file(pathlib.Path(f).resolve())
            for e in errs:
                print('ERROR', e)
            bad += len(errs)
            if not errs:
                print('OK', f)
        sys.exit(1 if bad else 0)
    check = '--check' in args
    built, errs = sources()
    for e in errs:
        print('ERROR', e)
    if errs:
        sys.exit(1)
    stale = 0
    for lang in EVENT_LANGS:
        event, trend, tech = built[lang]
        jobs = [(BANK / 'event' / f'{lang}.json', {'trend'}, event, True)]
        if lang in TOPIC_LANGS:
            jobs.append((BANK / f'{lang}.json', {'trend', 'tech'}, trend + tech, False))
        for path, cats, items, lines in jobs:
            old = load(path)
            others = [x for x in old if x['cat'] not in cats]
            keep = {re.sub(r'\s+', ' ', x['q'].strip().lower()) for x in others}
            clash = [x['q'] for x in items if re.sub(r'\s+', ' ', x['q'].strip().lower()) in keep]
            for q in clash:
                print('ERROR', path.relative_to(ROOT).as_posix(), 'already has this question in another category:', q)
            if clash:
                sys.exit(1)
            new = dump(others + items, lines)
            same = path.read_text(encoding='utf-8') == new
            label = path.relative_to(BANK).as_posix()
            print(f'{label}: {len(items)} generated ({len(others)} kept)' + ('' if same else '  *stale*' if check else '  written'))
            if not same:
                stale += 1
                if not check:
                    with open(path, 'w', encoding='utf-8', newline='\n') as f:
                        f.write(new)
    sys.exit(1 if check and stale else 0)


if __name__ == '__main__':
    main()
