# -*- coding: utf-8 -*-
"""Kaboomoon 게임 추가 소리 — scene/snd/make.py 의 악기·공간·음량·저장 함수를 그대로 가져다 쓴다.

    python scripts/kaboomoon/game/snd/make_more.py [--work <검사 그림·wav 를 둘 폴더>]

결과: game/assets/snd/*.mp3 + snd.json (새 소리만, 형식은 scene 과 같다). 외부 음원 없음, 씨앗 고정.
"""
import argparse, importlib.util, json, os, sys, tempfile
import numpy as np
from scipy import signal

sys.dont_write_bytecode = True      # scene/snd 에 __pycache__ 를 남기지 않는다
HERE = os.path.dirname(os.path.abspath(__file__))
_spec = importlib.util.spec_from_file_location(
    "kb_scene_snd", os.path.join(HERE, "..", "..", "scene", "snd", "make.py"))
m = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(m)

OUT = os.path.join(HERE, "..", "assets", "snd")
SR, N, T = m.SR, m.N, m.T
noise, lp, hp, bp, res = m.noise, m.lp, m.hp, m.bp, m.res
env, curve, phase, modal, mix, unit = m.env, m.curve, m.phase, m.modal, m.mix, m.unit
room, fade, sweep, pink, midi = m.room, m.fade_end, m.sweep, m.pink, m.midi
marimba, brass = m.marimba, m.brass


# ---------------------------------------------------------------- 작은 부품
def mar(note, d, decay=.11, hard=.8):
    return fade(marimba(midi(note), d, decay, hard), min(.04, d / 3))


def bell(note, d, decay=.2):
    f = midi(note)
    x = modal(d, [(f, decay, 1.0), (f * 1.004, decay * .85, .4), (f * 2.76, decay * .3, .28),
                  (f * 5.4, decay * .12, .1)], .0008)
    return fade(x, min(.06, d / 3))


def toy_drum(f=112, d=.3, decay=.075):
    body = modal(d, [(f, decay, 1.0), (f * 1.62, decay * .7, .55), (f * 2.37, decay * .45, .35)], .001)
    skin = lp(noise(d), 1400) * env(d, .0005, .018)
    return fade(unit(body + unit(skin) * .55), .05)


def clap():
    d = .2
    x = np.zeros(N(d))
    for at, g in [(0, .7), (.009, .85), (.019, 1.0)]:
        x += mix(d, (at, bp(noise(.03), 900, 3200) * env(.03, .0002, .004), g))
    x += mix(d, (.022, bp(noise(.15), 800, 2600) * env(.15, .001, .035), .55))
    return unit(x)


# ---------------------------------------------------------------- 소리들
def hop():
    d = .18
    f = curve(d, [(0, 230), (.025, 300), (.11, 560), (d, 610)], True) * (1 + .05 * np.sin(2 * np.pi * 34 * T(d)))
    ph = phase(f)
    band = (np.sin(ph) + .4 * np.sin(2 * ph) + .18 * np.sin(3 * ph)) * env(d, .005, .055)
    felt = lp(noise(d), 1300) * env(d, .0005, .01)
    x = band * .9 + unit(felt) * .45
    return fade(room(x, .08, .05, .4), .035)


def box():
    d = .35
    card = modal(d, [(214, .026, 1.0), (342, .022, .8), (527, .016, .6), (861, .009, .35)], .0006)
    paper = bp(noise(d), 1100, 4200) * env(d, .0004, .014)
    x = unit(card) * .95 + unit(paper) * .6
    for at, note, g in [(.075, 88, .34), (.125, 91, .3), (.175, 96, .26)]:
        x += mix(d, (at, bell(note, .17, .05), g))
    return fade(room(x, .14, .09, .7, 6000), .05)


def item():
    d = .4
    latch = modal(.05, [(1350, .006, 1), (2900, .003, .5)])
    x = mix(d, (0, latch, .35),
            (.01, mar(76, .2, .08), .75), (.10, mar(79, .2, .08), .85), (.19, mar(84, .21, .11), 1.0),
            (.19, bell(96, .21, .07), .16))
    f = curve(d, [(0, 260), (.3, 780), (d, 820)], True)
    x += np.sin(phase(f)) * curve(d, [(0, 0), (.03, .5), (.25, .8), (d, 0)]) * .09
    return fade(room(x, .12, .08, .6, 6000), .05)


def big():
    d = .6
    click = hp(noise(d), 1200) * env(d, .0002, .003)
    f = curve(d, [(0, 560), (.02, 300), (.07, 165), (.3, 118), (d, 105)], True)
    pop = (np.sin(phase(f)) + .4 * np.sin(2 * phase(f)) + .2 * np.sin(3 * phase(f))) * env(d, .002, .12)
    tub = modal(d, [(66, .2, .9), (112, .17, 1.0), (176, .14, .8), (271, .1, .55), (420, .06, .3)], .004)
    air = sweep(noise(d), [(0, 300), (.1, 1300), (.3, 700), (d, 320)], 1.2, "bp")
    air *= curve(d, [(0, 0), (.03, .5), (.1, 1), (.3, .45), (d, 0)])
    puff = lp(pink(d), 600) * env(d, .006, .11)
    x = unit(click) * .35 + pop * 1.0 + unit(tub) * 1.0 + unit(air) * .35 + unit(puff) * .6
    x = np.tanh(x * 1.35)
    return fade(room(x, .2, .2, 1.3, 2600), .13)


def bigboom():
    d = 1.1
    # scene 의 명중 폭발을 0.8배속으로 늘려 음을 내리고, 그 위에 솜 터지는 '퍼엉'과 낮은 한 방을 얹는다
    base = m.explosion(1.5, False)
    base = signal.resample_poly(base, 5, 4)[:N(d)]
    f = curve(d, [(0, 120), (.06, 70), (.3, 47), (d, 39)], True)
    sub = np.tanh(np.sin(phase(f)) * env(d, .004, .34, .05) * 2.0)
    poof = sweep(pink(d), [(0, 700), (.07, 3600), (.22, 1500), (.55, 600), (d, 300)], .7, "lp")
    poof *= curve(d, [(0, 0), (.015, .5), (.08, 1), (.25, .55), (.6, .22), (d, 0)])
    cotton = bp(noise(d), 1500, 6000) * curve(d, [(0, 0), (.05, .3), (.12, 1), (.35, .25), (d, 0)])
    # 휴대폰 스피커에서도 boom 보다 커야 한다: 300~1400Hz 솜뭉치 + 큰 종이통 울림
    meat = bp(noise(d), 300, 1400) * env(d, .002, .24, .05)
    tub = modal(d, [(302, .26, 1.0), (371, .22, .85), (468, .17, .65), (610, .12, .45)], .0015)
    x = unit(base) * .9 + sub * .55 + unit(poof) * .8 + unit(cotton) * .2 + unit(meat) * .75 + unit(tub) * .7
    x = x + .5 * bp(x, 320, 2600)
    x = np.tanh(unit(x) * 2.7)
    return fade(hp(room(x, .16, .3, 1.5, 2400), 32), .28)


DRILL_SEC = 0.9


def drill():
    """정확히 0.9초 주기. 모든 층이 한 바퀴 뒤에 제자리로 온다."""
    L = N(DRILL_SEC)
    t = np.arange(L) / SR
    x = np.zeros(L)

    def put(at, y, g):
        np.add.at(x, (int(round(at * SR)) + np.arange(len(y))) % L, g * y)

    n = 22                              # 드르르르: 초당 약 24 번
    for i in range(n):
        at = i * DRILL_SEC / n + m.RNG.uniform(-.002, .002)
        g = (1.0 if i % 2 == 0 else .72) * m.RNG.uniform(.85, 1)
        wood = modal(.04, [(410, .008, 1), (860, .005, .55), (1540, .003, .25)], .0007)
        put(at, wood, g * .8)
        crumb = bp(noise(.03), 700, 3000) * env(.03, .0004, .006)
        put(at + .006, unit(crumb), g * .26)
    # 태엽 모터: 0.9초에 정수 번 도는 음
    wob = 1 + .16 * np.sin(2 * np.pi * n * t / DRILL_SEC)
    motor = sum(np.sin(2 * np.pi * round(f * DRILL_SEC) / DRILL_SEC * t) * a
                for f, a in [(150, 1.0), (300, .45), (450, .22)])
    x += motor * wob * .2
    # 주기 잡음: 주파수 영역에서 걸러 이음매가 없다
    spec = np.fft.rfft(m.RNG.standard_normal(L))
    fq = np.fft.rfftfreq(L, 1 / SR)
    spec *= ((fq / 500) ** 4 / (1 + (fq / 500) ** 4)) / (1 + (fq / 2200) ** 4)
    x += unit(np.fft.irfft(spec, L)) * .13 * wob
    # 앞을 감아 붙여 필터도 주기적으로
    return lp(hp(np.tile(x, 3), 90), 5200)[L:2 * L]


def magnet():
    d = .9
    t = T(d)
    f = curve(d, [(0, 105), (.25, 170), (.65, 320), (d, 520)], True)
    rate = curve(d, [(0, 7), (d, 19)])
    wob = 1 + .32 * np.sin(phase(rate))
    ph = phase(f * (1 + .012 * np.sin(phase(rate))))
    hum = np.sin(ph) + .55 * np.sin(2 * ph) + .3 * np.sin(3 * ph) + .14 * np.sin(5 * ph)
    shim = np.sin(phase(f * 4.01)) * .12 * np.clip(t / d, 0, 1)
    air = sweep(noise(d), [(0, 350), (.6, 1200), (d, 2400)], 2.0, "bp")
    e = curve(d, [(0, 0), (.08, .4), (.45, .7), (.8, 1), (d, 0)])
    x = (hum * wob * .6 + shim + unit(air) * .14) * e
    return fade(room(x, .14, .12, .9), .07)


def spring():
    d = .3
    t = T(d)
    f = curve(d, [(0, 250), (.05, 390), (d, 470)], True) * (1 + .3 * np.sin(2 * np.pi * 21 * t) * np.exp(-t / .12))
    ph = phase(f)
    coil = (np.sin(ph) + .5 * np.sin(2 * ph) + .28 * np.sin(3 * ph) + .12 * np.sin(4 * ph)) * env(d, .004, .095)
    tw = modal(d, [(1240, .03, 1), (1910, .02, .5)])
    x = coil + tw * .2 + unit(lp(noise(d), 1000) * env(d, .0005, .01)) * .35
    return fade(room(x, .12, .08, .6), .05)


def shield():
    d = .4
    x = mix(d, (0, bell(84, .4, .11), .7), (.045, bell(91, .35, .12), .55), (.095, bell(96, .3, .1), .4))
    for at, a, b in [(0, 600, 1350), (.07, 780, 1750), (.14, 950, 2100)]:     # 물방울
        f = curve(.07, [(0, a), (.07, b)], True)
        x += mix(d, (at, np.sin(phase(f)) * env(.07, .006, .018), .26))
    air = sweep(noise(d), [(0, 1800), (d, 6500)], 2.5, "bp") * curve(d, [(0, 0), (.1, 1), (d, 0)])
    x += unit(air) * .07
    return fade(room(x, .24, .2, 1.1, 7000), .1)


def block():
    d = .35
    ding = modal(d, [(1760, .075, 1.0), (1771, .06, .4), (2830, .035, .4), (4410, .018, .18)], .0005)
    tak = bp(noise(d), 2000, 6000) * env(d, .0002, .002)
    f = curve(.12, [(0, 260), (.035, 620), (.12, 700)], True)
    pop = np.sin(phase(f)) * env(.12, .003, .026) + unit(lp(noise(.12), 1500) * env(.12, .0004, .006)) * .3
    x = mix(d, (0, ding, .62), (0, unit(tak), .25), (.13, pop, .95))
    return fade(room(x, .14, .1, .7, 6000), .06)


def crown():
    d = .7
    x = mix(d, (0, brass(392.0, .19), .85), (0, brass(261.63, .19), .3),
            (.19, brass(523.25, .48, .006), 1.0), (.19, brass(392.0, .48, .004), .42),
            (0, toy_drum(), .25), (.19, toy_drum(), .4), (.19, bell(96, .45, .14), .12))
    x = np.tanh(x * .9)
    return fade(room(x, .18, .18, 1.1, 5200), .12)


def revenge():
    d = .8
    x = mix(d, (0, brass(523.25, .09), .8), (.09, brass(659.25, .09), .85), (.18, brass(783.99, .28, .007), 1.0),
            (0, mar(72, .15), .5), (.09, mar(76, .15), .5), (.18, mar(84, .35, .14), .55),
            (.18, toy_drum(), .35), (.47, clap(), .85), (.47, bell(96, .3, .09), .14))
    x = np.tanh(x * .95)
    return fade(room(x, .17, .16, 1.0, 5200), .1)


def hurt():
    d = .45
    f1 = curve(.09, [(0, 520), (.03, 930), (.09, 760)], True)
    pew = (np.sin(phase(f1)) + .25 * np.sin(2 * phase(f1))) * env(.09, .003, .035)
    f2 = curve(.34, [(0, 620), (.34, 190)], True) * (1 + .04 * np.sin(2 * np.pi * 17 * T(.34)))
    ph = phase(f2)
    down = (np.sin(ph) + .4 * np.sin(2 * ph) + .18 * np.sin(3 * ph)) * curve(.34, [(0, 0), (.015, 1), (.2, .6), (.34, 0)])
    bonk = modal(d, [(230, .03, 1), (385, .02, .6)], .001)
    x = mix(d, (0, pew, .9), (0, unit(bonk), .5), (.095, down, .7))
    return fade(room(x, .1, .08, .6, 4000), .05)


def beep():
    d = .15
    x = marimba(midi(79), d, .06, .9)
    x += modal(d, [(midi(79), .045, .6)], .002)
    return fade(room(x, .08, .04, .4, 6000), .04)


def go():
    d = .6
    x = mix(d, (0, brass(523.25, .55, .005), .8), (0, brass(659.25, .55, .005), .65),
            (0, brass(783.99, .55, .006), .7), (0, brass(261.63, .5), .35),
            (0, toy_drum(), .7), (0, bell(96, .55, .18), .18), (0, mar(84, .3, .12), .4))
    x = np.tanh(x * .75)
    return fade(room(x, .18, .18, 1.1, 5600), .13)


def final():
    d = 1.2
    x = mix(d, (0, bell(79, .8, .22), .9), (0, toy_drum(), .45),
            (.24, bell(84, .8, .24), 1.0), (.24, toy_drum(), .45))
    for i, note in enumerate([67, 71, 72, 74, 76, 79, 83, 84]):
        at = .50 + i * .058
        x += mix(d, (at, mar(note, .18, .07), .36 + .04 * i))
        x += mix(d, (at, toy_drum(175, .1, .025), .08 + .025 * i))
    x += mix(d, (.965, brass(783.99, .23), .5), (.965, brass(1046.5, .23), .42), (.965, toy_drum(), .55))
    x = np.tanh(x * .8)
    return fade(room(x, .18, .2, 1.1, 5600), .11)


def end_bell():
    d = 1.4

    def strike(g):
        f = midi(79)
        y = modal(1.05, [(f, .34, 1.0), (f * 1.006, .3, .55), (f * 2.0, .18, .3), (f * 2.74, .12, .35),
                         (f * 5.1, .05, .15)], .0007)
        y += unit(hp(noise(1.05), 3500) * env(1.05, .0002, .0025)) * .25
        return fade(y, .2) * g
    x = mix(d, (0, strike(.75), 1), (.17, strike(.8), 1), (.34, strike(1.0), 1), (.34, toy_drum(), .5))
    return fade(room(x, .2, .28, 1.3, 6500), .3)


def newmoon():
    d = 1.3
    t = T(d)
    swell = np.zeros_like(t)
    bend = curve(d, [(0, .94), (.9, 1.0), (d, 1.0)])
    for note in (48, 55, 60, 64, 67):
        for det in (-.004, .004):
            ph = phase(midi(note) * (1 + det) * bend) + m.RNG.uniform(0, 6.28)
            swell += np.sin(ph) + .25 * np.sin(2 * ph) + .1 * np.sin(3 * ph)
    swell *= curve(d, [(0, 0), (.3, .12), (.95, 1), (1.1, .8), (d, 0)])
    air = sweep(pink(d), [(0, 250), (.95, 3200), (d, 2000)], .8, "lp")
    air *= curve(d, [(0, 0), (.3, .1), (.95, 1), (d, 0)])
    x = mix(d, (0, toy_drum(98, .35, .09), .75), (.2, toy_drum(73.4, .5, .14), 1.0),
            (.93, bell(88, .37, .12), .22), (.99, bell(91, .31, .1), .18), (1.05, bell(96, .25, .09), .15))
    x = x + unit(swell) * .62 + unit(air) * .2
    return fade(room(x, .2, .26, 1.4, 4200), .16)


def win():
    d = 3.5
    x = np.zeros(N(d))

    def add(at, y, g):
        nonlocal x
        x = x + mix(d, (at, y, g))
    # (시작, 음, 길이) — 8분음표 0.19초
    e = .19
    for at, note, ln in [(0, 67, 1), (1, 72, 1), (2, 76, 1), (3, 79, 2), (5, 76, 1), (6, 81, 2),
                         (8, 77, 1), (9, 79, 1), (10, 83, 2), (12, 84, 6)]:
        dur = ln * e + (.04 if ln < 6 else 0)
        add(at * e, brass(midi(note), dur, .006 if ln > 1 else 0), .72)
        add(at * e, mar(note + 12, min(dur + .1, .6), .12), .2)
    for at, notes, ln in [(0, (48, 55), 3), (3, (60, 64), 3), (6, (57, 65), 2), (8, (59, 62), 4), (12, (60, 64, 67), 6)]:
        for note in notes:
            add(at * e, brass(midi(note), ln * e), .24)
    for at in (0, 3, 6, 8, 10, 12):
        add(at * e, toy_drum(), .42)
    add(11.5 * e, toy_drum(175, .1, .025), .22)
    add(12 * e, clap(), .35)
    for i, note in enumerate([96, 100, 103, 108]):
        add(12 * e + .1 + i * .11, bell(note, .6, .16), .09)
    x = np.tanh(x * .75)
    return fade(room(x, .2, .28, 1.2, 5400), .35)


def lose():
    d = 2.0

    def pipe(note, dur):                # 부드러운 장난감 오카리나
        f = midi(note) * (1 + .006 * np.sin(2 * np.pi * 5.2 * T(dur)) * np.clip((T(dur) - .15) / .2, 0, 1))
        ph = phase(f)
        y = np.sin(ph) + .12 * np.sin(2 * ph) + .06 * np.sin(3 * ph)
        y *= curve(dur, [(0, 0), (.03, 1), (dur * .6, .7), (dur, 0)])
        return y + unit(bp(noise(dur), 1500, 4000) * env(dur, .004, .03)) * .05
    x = np.zeros(N(d))
    for at, note, dur in [(0, 76, .34), (.34, 72, .34), (.68, 74, .34), (1.02, 72, .95)]:
        x += mix(d, (at, pipe(note, dur), .6), (at, mar(note, min(dur + .1, .6), .13, .5), .5))
    # 마지막은 따뜻한 장화음으로 — '다음 판에 또'
    for k, note in enumerate((48, 55, 64)):
        x += mix(d, (1.02 + k * .035, m.pluck(midi(note), .9, .2, .997), .3))
    return fade(room(x, .18, .22, 1.0, 4500), .25)


def rankup():
    d = 2.0
    x = np.zeros(N(d))
    for i, note in enumerate([60, 64, 67, 72, 76, 79]):
        x += mix(d, (i * .1, m.pluck(midi(note), .8, .6, .997), .45), (i * .1, mar(note + 12, .3, .1), .42))
    for note, g in [(72, .55), (76, .45), (79, .5), (84, .6)]:
        x += mix(d, (.66, brass(midi(note), 1.1, .006), g * .62))
    x += mix(d, (.66, toy_drum(), .55), (.66, bell(96, 1.2, .35), .2),
             (.82, bell(100, .9, .22), .13), (.96, bell(103, .9, .22), .11), (1.1, bell(108, .8, .2), .08))
    x = np.tanh(x * .8)
    return fade(room(x, .22, .28, 1.2, 6000), .35)


# ---------------------------------------------------------------- 막판 배경음
BPM, BARS = 128, 8
BEAT = 60.0 / BPM
L = N(BARS * 4 * BEAT)          # 15.0초 = 661500 표본


def bgm2():
    """scene 의 bgm 과 같은 조(C)·화음 진행·선율을 128BPM 으로, 타악기를 붙여서."""
    bus = np.zeros((2, L))

    def put(beat, x, g, pan=0.0, jitter=True):
        at = int(round(beat * BEAT * SR)) + (int(m.RNG.integers(-90, 91)) if jitter else 0)
        idx = (at + np.arange(len(x))) % L          # 꼬리는 앞으로 감긴다 → 이음매 없음
        th = (pan + 1) * np.pi / 4
        np.add.at(bus[0], idx, x * g * np.cos(th))
        np.add.at(bus[1], idx, x * g * np.sin(th))

    chords = [(48, [60, 64, 67, 72]), (45, [57, 60, 64, 69]), (41, [57, 60, 65, 69]), (43, [59, 62, 67, 71]),
              (48, [60, 64, 67, 72]), (40, [59, 64, 67, 71]), (41, [57, 60, 65, 69]), (43, [59, 62, 65, 67])]
    pattern = [0, 2, 1, 2, 3, 2, 1, 2]
    melody = [
        [(0, 76, 1.5), (1.5, 79, .5), (2, 76, 1), (3, 72, 1)],
        [(0, 74, .5), (.5, 72, .5), (1, 69, 2)],
        [(0, 72, 1), (1, 77, 1), (2, 81, 1.5), (3.5, 79, .5)],
        [(0, 79, 1), (1, 74, 1.5), (3, 71, .5), (3.5, 74, .5)],
        [(0, 76, 1.5), (1.5, 79, .5), (2, 84, 1.5), (3.5, 81, .5)],
        [(0, 79, 1), (1, 76, 1), (2, 71, 2)],
        [(0, 77, .5), (.5, 81, .5), (1, 84, 1), (2, 81, 1), (3, 77, 1)],
        [(0, 79, 1.5), (1.5, 77, .5), (2, 74, 1), (3, 71, .5), (3.5, 74, .5)],
    ]
    for bar, (root, notes) in enumerate(chords):
        b0 = bar * 4
        for i, p in enumerate(pattern):
            acc = 1.0 if i % 4 == 0 else (.75 if i % 2 == 0 else .6)
            put(b0 + i * .5, m.pluck(midi(notes[p]), .8, .45), .26 * acc, -0.45)
        for i, note in enumerate([root, root + 7, root + 12, root + 7]):     # 걷는 베이스
            put(b0 + i, m.pluck(midi(note), .7, .14, .996), .46 if i == 0 else .34, 0.0)
        for beat, note, ln in melody[bar]:
            put(b0 + beat, mar(note, min(ln * BEAT + .3, .9), .13 + .06 * ln, .8), .28, 0.34)
            if bar >= 4:        # 후반 4마디는 놋쇠가 함께
                put(b0 + beat, brass(midi(note - 12), max(ln * BEAT * .85, .16)), .085, -0.12)
        for beat in range(4):
            d = .3
            f = curve(d, [(0, 140), (.035, 94), (d, 76)], True)
            kick = np.sin(phase(f)) * env(d, .002, .075) + unit(lp(noise(d), 1000) * env(d, .001, .01)) * .24
            put(b0 + beat, fade(kick, .06), .34 if beat % 2 == 0 else .24, 0.0, False)
            block_ = modal(.07, [(1180, .01, 1), (2670, .005, .5), (430, .012, .4)])
            if beat % 2:        # 2·4박 나무토막 + 솜 스네어
                put(b0 + beat, unit(block_), .14, -0.2, False)
                sn = unit(bp(noise(.14), 900, 4500) * env(.14, .001, .028))
                put(b0 + beat, sn, .085, 0.08, False)
            stab = sum(m.pluck(midi(n), .22, .5, .992) for n in notes[:3])   # 엇박 화음
            put(b0 + beat + .5, unit(stab), .12, 0.45)
        for i in range(16):     # 16분 셰이커
            d = .06
            sh = unit(bp(noise(d), 3800, 8500) * env(d, .006, .012))
            put(b0 + i * .25, sh, [.034, .014, .048, .018][i % 4], .22)
        if bar % 4 == 3:        # 4마디째 끝 북 채우기
            for i, f in enumerate([190, 190, 160, 160, 130, 112]):
                put(b0 + 2.5 + i * .25, toy_drum(f, .16, .04), .13 + .022 * i, -0.3 + .12 * i, False)
        if bar % 2 == 1:
            put(b0 + 3, bell(notes[-1] + 24, .8, .2), .035, -0.6 if bar % 4 == 1 else 0.6)

    out = np.zeros_like(bus)
    for ch in range(2):
        n = N(.9)
        t = np.arange(n) / SR
        ir = lp(m.RNG.standard_normal(n), 3400) * np.exp(-t / .2) * np.clip((t - .016) / .03, 0, 1)
        ir /= np.sqrt(np.sum(ir ** 2))
        wet = np.fft.irfft(np.fft.rfft(bus[ch]) * np.fft.rfft(ir, L), L)
        y3 = np.tile(bus[ch] + .18 * wet, 3)
        out[ch] = lp(hp(y3, 55), 9500, 1)[L:2 * L]
    return out


# ---------------------------------------------------------------- 저장
# name: (함수, 목표 LUFS, 천장 dBFS, 설명)
SOUNDS = [
    ("hop", hop, -21, -4, "폴짝: 고무줄 튕김"),
    ("box", box, -18, -4, "상자 맞힘: 종이 상자 톡 + 반짝"),
    ("item", item, -19.5, -4, "아이템 장전: 마림바 E-G-C 올라감"),
    ("big", big, -14, -2.4, "왕폭탄 발사: 낮고 묵직한 퐁"),
    ("bigboom", bigboom, -9.0, -2.0, "왕폭탄 폭발: boom 보다 낮고 큰 솜 터짐"),
    ("drill", drill, -23, -6, "드릴이 치즈를 뚫음. 0.9초 반복, 아래 loop 값을 쓸 것. 끝낼 때는 50ms 로 줄여 끊기"),
    ("magnet", magnet, -19, -4, "왕자석 끌어당김: 웅— 올라감"),
    ("spring", spring, -19, -4, "통통볼 튐: 뽀잉"),
    ("shield", shield, -20, -5, "방패 켜짐: 유리 방울"),
    ("block", block, -17.5, -3.5, "방패가 막음: 띵—뽁"),
    ("crown", crown, -17, -3, "왕관 바뀜: 장난감 놋쇠 G-C"),
    ("revenge", revenge, -16, -2.5, "복수 성공: C-E-G + 박수"),
    ("hurt", hurt, -18, -4, "내가 맞음: 뿅 + 아래로"),
    ("beep", beep, -20, -5, "카운트다운 마림바 G5"),
    ("go", go, -15.5, -2.5, "시작: 밝은 C 화음"),
    ("final", final, -15, -2.5, "막판 2배 알림: 종 두 번 + 상승"),
    ("bell", end_bell, -16, -3, "끝 종: 땡땡땡"),
    ("newmoon", newmoon, -14.5, -2.4, "새 달: 두둥 + 부풀어 오름"),
    ("win", win, -15.5, -2.5, "1등 축하 곡 3.5초"),
    ("lose", lose, -20, -4, "1등이 아님: 귀엽게 아쉬운 네 음 E-C-D-C"),
    ("rankup", rankup, -16, -2.8, "계급 오름: 펼친 화음 + 놋쇠 + 방울"),
]


def save_loop(name, x, kbps, ch, work):
    """끊김 없는 반복: 앞뒤 문맥을 붙여 인코딩하고 LAME 태그로 잘라낸다(scene bgm 과 같은 방법)."""
    x2 = np.atleast_2d(x)
    wav, mp3 = os.path.join(work, name + ".wav"), os.path.join(OUT, name + ".mp3")
    m.write_wav(wav, np.concatenate([x2[:, -m.CTX:], x2, x2[:, :m.CTX]], axis=1))
    m.encode(wav, mp3, kbps, ch)
    m.patch_gapless(mp3, m.CTX, m.CTX)
    y = m.decode(mp3, ch)
    assert y.shape[1] == x2.shape[1], (name, y.shape[1], x2.shape[1])
    return mp3, y, m.decode(mp3, ch, raw=True)


def loop_info(samples):
    sec = samples / SR
    return {"sec": sec, "samples": samples, "untrimmedStartSec": m.UNTRIMMED_START,
            "how": "decodeAudioData 결과가 %g초면 loop=true 그대로, 더 길면(지연을 안 자르는 브라우저) "
                   "loopStart=untrimmedStartSec, loopEnd=loopStart+%g" % (sec, sec)}


def build(work):
    meta, dec, raws = {}, {}, {}
    for idx, (name, fn, target, ceil, note) in enumerate(SOUNDS):
        m.RNG = np.random.default_rng(2000 + idx)
        if name == "drill":
            x = fn()
            g = x
            for _ in range(4):      # 반복 신호라 이어 붙인 채로 음량을 잰다
                err = target - m.loudness(np.tile(g, 3))
                g = m.limit(np.tile(g * 10 ** (err / 20), 3), 10 ** (ceil / 20))[len(x):2 * len(x)]
            mp3, y, raw = save_loop(name, g, 96, 1, work)
            meta[name] = m.entry(mp3, y, raw, m.loudness(np.tile(y, 3)), note)
            meta[name]["loop"] = loop_info(len(x))
        else:
            x = m.level(hp(fn(), 28), target, ceil)
            first = np.argmax(np.abs(x) > 10 ** (-46 / 20))
            x = x[max(0, first - N(.0003)):]
            x[:8] *= np.linspace(0, 1, 8)
            x = fade(x, .008)
            wav, mp3 = os.path.join(work, name + ".wav"), os.path.join(OUT, name + ".mp3")
            for _ in range(5):
                m.write_wav(wav, x)
                m.encode(wav, mp3, 96, 1)
                y = m.decode(mp3, 1)
                over = m.db(np.abs(y).max()) - (m.PEAK_MAX - .15)
                if over <= 0:
                    break
                x = x * 10 ** (-(over + .1) / 20)
            raw = m.decode(mp3, 1, raw=True)
            meta[name] = m.entry(mp3, y, raw, m.loudness(y), note)
        dec[name], raws[name] = y, raw

    m.RNG = np.random.default_rng(78)
    x = m.level(bgm2(), -22.5, -5, is_bgm=True)
    mp3, y, raw = save_loop("bgm2", x, 80, 2, work)
    meta["bgm2"] = m.entry(mp3, y, raw, m.integrated(y),
                           "막판 배경음: bgm 과 같은 조·선율 8마디 128BPM + 타악기, 15초 반복. 아래 loop 값을 쓸 것")
    meta["bgm2"]["loop"] = loop_info(L)
    dec["bgm2"], raws["bgm2"] = y, raw
    return meta, dec, raws


def report(meta, dec, raws, work):
    print("%-8s %6s %7s %7s %7s %7s %8s %7s %7s" %
          ("name", "ms", "peak", "lufs", "rms", "onset", "end5ms", "maxstep", "bytes"))
    for n, e in meta.items():
        y = dec[n]
        print("%-8s %6d %7.2f %7.1f %7.1f %7.2f %8.1f %7.3f %7d" % (
            n, e["ms"], e["peak"], e["lufs"], m.db(np.sqrt(np.mean(y ** 2))), e["onsetMs"],
            m.db(np.sqrt(np.mean(y[:, -N(.005):] ** 2))), np.abs(np.diff(y, axis=1)).max(), e["bytes"]))
    total = sum(e["bytes"] for e in meta.values())
    print("files", len(meta), "total bytes", total, "= %.1f KB (한도 420KB)" % (total / 1024))
    for n in ("drill", "bgm2"):
        y = dec[n]
        k0 = int(round(m.UNTRIMMED_START * SR))
        for label, z in (("trimmed", y), ("untrimmed", raws[n][:, k0:k0 + y.shape[1]])):
            jump = np.abs(z[:, 0] - z[:, -1]).max()
            step = np.abs(np.diff(z, axis=1))
            a = m.db(np.sqrt(np.mean(z[:, -N(.05):] ** 2)))
            b = m.db(np.sqrt(np.mean(z[:, :N(.05)] ** 2)))
            print("loop %-6s %-9s len %d  seam jump %.4f (step 중앙 99%% %.4f, 99.9%% %.4f)  rms50ms end %.1f start %.1f" %
                  (n, label, z.shape[1], jump, np.percentile(step, 99), np.percentile(step, 99.9), a, b))
        seam = np.concatenate([y[:, -N(.45):], y[:, :N(.45)]], axis=1).mean(axis=0)
        m.spectro(seam * 2, 900, 300).save(os.path.join(work, n + "_seam.png"))


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--work", default=os.path.join(tempfile.gettempdir(), "kaboomoon_snd_more"))
    work = ap.parse_args().work
    os.makedirs(work, exist_ok=True)
    os.makedirs(OUT, exist_ok=True)
    meta, dec, raws = build(work)
    with open(os.path.join(OUT, "snd.json"), "w", encoding="utf-8") as f:
        json.dump(meta, f, ensure_ascii=False, indent=1)
    items = [(n, dec[n], meta[n]) for n in meta]
    for i in range(0, len(items), 12):
        m.sheet(items[i:i + 12], os.path.join(work, "spectro%d.png" % (i // 12 + 1)))
    report(meta, dec, raws, work)


if __name__ == "__main__":
    main()
