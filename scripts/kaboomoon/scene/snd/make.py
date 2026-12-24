# -*- coding: utf-8 -*-
"""Kaboomoon 시험 장면 소리 — numpy/scipy 합성 → ffmpeg(libmp3lame) → assets/snd.

    python scripts/kaboomoon/scene/snd/make.py [--work <검사 그림·wav 를 둘 폴더>]

외부 음원 없음. 씨앗이 고정돼 같은 결과가 다시 나온다.
"""
import argparse, json, os, subprocess, tempfile, wave
import numpy as np
from scipy import signal
from PIL import Image, ImageDraw, ImageFont

SR = 44100
FFMPEG = r"C:\ffmpeg\bin\ffmpeg.exe" if os.path.exists(r"C:\ffmpeg\bin\ffmpeg.exe") else "ffmpeg"
HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, "..", "assets", "snd")
RNG = np.random.default_rng(1)


# ---------------------------------------------------------------- 기본 도구
def N(sec):
    return int(round(sec * SR))


def T(sec):
    return np.arange(N(sec)) / SR


def noise(sec):
    return RNG.standard_normal(N(sec))


def pink(sec):
    n = N(sec)
    f = np.fft.rfft(RNG.standard_normal(n))
    k = np.arange(len(f), dtype=float)
    k[0] = 1
    x = np.fft.irfft(f / np.sqrt(k), n)
    return x / (np.std(x) + 1e-12)


def filt(x, kind, f, order=2):
    return signal.sosfilt(signal.butter(order, f, kind, fs=SR, output="sos"), x)


def lp(x, f, o=2): return filt(x, "lowpass", f, o)
def hp(x, f, o=2): return filt(x, "highpass", f, o)
def bp(x, lo, hi, o=2): return filt(x, "bandpass", [lo, hi], o)


def res(x, f, q):
    b, a = signal.iirpeak(f, q, fs=SR)
    return signal.lfilter(b, a, x)


def sweep(x, fpts, q=0.8, mode="lp", block=64):
    """시간에 따라 움직이는 2차 필터. fpts = [(초, Hz), ...]"""
    y = np.zeros_like(x)
    z = np.zeros(2)
    ts, fs = zip(*fpts)
    for i in range(0, len(x), block):
        f = float(np.exp(np.interp(i / SR, ts, np.log(fs))))
        w = 2 * np.pi * min(f, SR * 0.45) / SR
        al, cs = np.sin(w) / (2 * q), np.cos(w)
        if mode == "lp":
            b = np.array([(1 - cs) / 2, 1 - cs, (1 - cs) / 2])
        else:
            b = np.array([al, 0, -al])
        a = np.array([1 + al, -2 * cs, 1 - al])
        y[i:i + block], z = signal.lfilter(b / a[0], a / a[0], x[i:i + block], zi=z)
    return y


def env(sec, attack, decay, hold=0.0):
    """빠른 올림 + 지수 감쇠. decay = 1/e 시간."""
    t = T(sec)
    e = np.exp(-np.maximum(t - attack - hold, 0) / decay)
    return e * np.clip(t / max(attack, 1.0 / SR), 0, 1)


def curve(sec, pts, log=False):
    ts, vs = zip(*pts)
    if log:
        return np.exp(np.interp(T(sec), ts, np.log(vs)))
    return np.interp(T(sec), ts, vs)


def phase(f):
    return 2 * np.pi * np.cumsum(f) / SR


def modal(sec, modes, attack=0.0004):
    """modes = [(Hz, 감쇠 1/e 초, 크기)] — 나무·유리·통의 공진."""
    t = T(sec)
    y = np.zeros_like(t)
    for f, d, a in modes:
        y += a * np.sin(2 * np.pi * f * t + RNG.uniform(-0.3, 0.3)) * np.exp(-t / d)
    return y * np.clip(t / attack, 0, 1)


def mix(total, *layers):
    """layers = (시작초, 신호, 크기)"""
    out = np.zeros(N(total))
    for at, x, g in layers:
        i = N(at)
        n = min(len(x), len(out) - i)
        if n > 0:
            out[i:i + n] += g * x[:n]
    return out


def unit(x):
    return x / (np.max(np.abs(x)) + 1e-12)


def room(x, wet=0.14, tail=0.18, size=1.0, damp=3800):
    """작은 방: 초기 반사 몇 개 + 짧고 어두운 잔향 꼬리."""
    n = N(tail * 2.2)
    ir = np.zeros(n)
    for ms, g in [(7.3, .55), (11.9, -.42), (17.1, .36), (23.7, -.27), (31.3, .2), (41.9, -.14)]:
        i = N(ms * size / 1000)
        if i < n:
            ir[i] += g
    t = np.arange(n) / SR
    late = lp(RNG.standard_normal(n), damp) * np.exp(-t / (tail * 0.45)) * np.clip((t - 0.012) / 0.02, 0, 1)
    ir += late * 0.9 / np.sqrt(np.sum(late ** 2) + 1e-12)
    w = signal.fftconvolve(x, ir)[:len(x)]
    return x + wet * w


def fade_end(x, sec):
    n = min(N(sec), len(x))
    x = x.copy()
    x[-n:] *= np.cos(np.linspace(0, np.pi / 2, n)) ** 2
    return x


# ---------------------------------------------------------------- 소리들
def tick(k):
    p = [1.0, 0.93, 1.085][k]
    d = 0.055
    snap = bp(noise(d), 2200, 7000) * env(d, 0.0002, 0.0016)
    wood = modal(d, [(1180 * p, .0075, 1), (2670 * p, .0045, .6), (4350 * p, .0025, .3)])
    knock = modal(d, [(430 * p, .008, .55)])
    pawl = mix(d, (0.011 + 0.002 * k, modal(.03, [(1900 * p, .003, 1), (3300 * p, .002, .5)]), 1))
    x = unit(snap) * .7 + wood * .75 + knock * .6 + pawl * .22
    return fade_end(room(x, .07, .03, .35), .012)


def pull():
    d = 0.27
    # 가죽 뽀드득: 붙었다 미끄러지는 불규칙한 펄스열이 좁은 공진을 때린다
    exc = np.zeros(N(d))
    t = 0.0
    while t < 0.235:
        rate = np.interp(t, [0, .1, .235], [55, 85, 150])
        i = N(t)
        burst = noise(.0016) * env(.0016, .0001, .0005)
        n = min(len(burst), len(exc) - i)
        exc[i:i + n] += burst[:n] * RNG.uniform(.45, 1.0) * np.interp(t, [0, .05, .2, .235], [.9, .6, 1, .5])
        t += (1 / rate) * RNG.uniform(.82, 1.2)
    creak = res(exc, 640, 9) * 1.0 + res(exc, 1180, 12) * .8 + res(exc, 2050, 10) * .5 + res(exc, 330, 6) * .5
    f = curve(d, [(0, 150), (.25, 262)], True) * (1 + .02 * np.sin(2 * np.pi * 31 * T(d)))
    ph = phase(f)
    rubber = (np.sin(ph) + .5 * np.sin(2 * ph) + .33 * np.sin(3 * ph) + .2 * np.sin(5 * ph))
    rubber *= curve(d, [(0, 0), (.02, .5), (.2, 1), (.25, .6), (.27, 0)])
    leather = bp(noise(d), 900, 3200) * curve(d, [(0, .2), (.004, 1), (.05, .35), (.2, .7), (.27, 0)])
    x = unit(creak) * 1.0 + unit(rubber) * .34 + unit(leather) * .17
    return fade_end(room(x, .1, .06, .5), .03)


def launch():
    d = 0.66
    click = hp(noise(d), 1800) * env(d, .0002, .0022)
    # 퐁: 병 입구 공명이 마개가 빠지며 뚝 떨어진다
    f = curve(d, [(0, 1050), (.012, 640), (.04, 390), (.2, 330)], True)
    pop = (np.sin(phase(f)) + .28 * np.sin(2 * phase(f))) * env(d, .0012, .055)
    barrel = modal(d, [(98, .17, 1.0), (163, .13, .85), (247, .11, .7), (389, .07, .5), (612, .04, .25)], .003)
    air = sweep(noise(d), [(0, 500), (.08, 2600), (.25, 1500), (.66, 600)], 1.3, "bp")
    air *= curve(d, [(0, 0), (.025, .35), (.09, 1), (.3, .4), (.66, 0)])
    puff = lp(pink(d), 900) * env(d, .004, .07)
    x = unit(click) * .55 + pop * .95 + unit(barrel) * .85 + unit(air) * .42 + unit(puff) * .5
    x = np.tanh(x * 1.25)
    return fade_end(room(x, .2, .22, 1.1), .12)


def whistle():
    d = 2.6
    t = T(d)
    f = curve(d, [(0, 1380), (.12, 1560), (.8, 1240), (1.7, 920), (2.6, 590)], True)
    vib = 1 + .011 * np.sin(2 * np.pi * 5.6 * t) * np.clip(t / .5, 0, 1) + .0035 * lp(noise(d), 9) * 6
    ph = phase(f * vib)
    tone = np.sin(ph) + .10 * np.sin(2 * ph + .4) + .05 * np.sin(3 * ph + 1.1)
    # 숨소리: 음을 따라다니는 좁은 띠 잡음
    nb = lp(noise(d), 120, 2)
    nb2 = lp(noise(d), 120, 2)
    breath = unit(nb * np.cos(ph) - nb2 * np.sin(ph))
    hiss = unit(bp(noise(d), 2500, 7000))
    e = curve(d, [(0, .0), (.006, .45), (.09, 1), (.6, .85), (1.8, .72), (2.25, .45), (2.6, 0)])
    e *= 1 + .07 * np.sin(2 * np.pi * 5.6 * t + 1.3)
    chiff = bp(noise(d), 900, 4000) * env(d, .0006, .012)
    x = (tone * .82 + breath * .2 + hiss * .025) * e + unit(chiff) * .25
    return fade_end(room(x, .16, .2, 1.0, 5000), .2)


def crumb_hit(f, d=0.05):
    k = bp(noise(d), f * .7, min(f * 2.6, 9000)) * env(d, .0003, .004)
    m = modal(d, [(f, .009, 1), (f * 2.41, .004, .4)])
    pad = lp(noise(d), 700) * env(d, .001, .01)
    return unit(k) * .55 + m * .6 + unit(pad) * .35


def explosion(d, big):
    t = T(d)
    s = 1.0 if not big else 1.2
    # 1) 때림: 첫 5ms
    slap = hp(noise(d), 1400) * env(d, .0001, .0028 * s)
    crack = bp(noise(d), 700, 4200) * env(d, .0003, .016 * s)
    # 2) 한 방: 음이 떨어지는 저음
    if not big:
        f = curve(d, [(0, 190), (.035, 105), (.12, 74), (.5, 57), (d, 53)], True)
    else:
        f = curve(d, [(0, 165), (.045, 88), (.16, 62), (.7, 47), (d, 43)], True)
    ph = phase(f)
    thud = (np.sin(ph) + .22 * np.sin(2 * ph)) * env(d, .0025, .30 * s, .02)
    thud = np.tanh(thud * 2.2)
    # 3) 휴대폰에서도 들리는 몸통 150~400Hz (+ 600 언저리)
    body = modal(d, [(172, .19 * s, .9), (223, .16 * s, 1.0), (291, .13 * s, .85),
                     (367, .10 * s, .7), (455, .07, .4), (640, .05, .28)], .0015)
    punch = bp(noise(d), 150, 420) * env(d, .002, .13 * s, .01)
    # 4) 폭신한 솜 몸통
    fluff = sweep(pink(d), [(0, 5200), (.04, 2600), (.2, 900), (.6, 420), (d, 260)], .7, "lp")
    fluff *= env(d, .006, .24 * s, .03) * (1 + .22 * lp(noise(d), 22) * 4)
    cotton = bp(noise(d), 1200, 5000) * env(d, .012, .09 * s)
    # 작은 스피커용 '속살': 300~1400Hz 솜뭉치 + 두꺼운 종이통 공진
    meat = bp(noise(d), 300, 1400) * env(d, .0015, .17 * s, .025)
    drumskin = modal(d, [(318, .17 * s, 1.0), (404, .14 * s, .9), (523, .11 * s, .75),
                         (688, .08, .55), (905, .055, .35)], .001)
    x = (unit(slap) * 1.3 + unit(crack) * 1.0 + thud * .70 + unit(body) * .8 + unit(punch) * .6
         + unit(fluff) * .85 + unit(cotton) * .36 + unit(meat) * .9 + unit(drumskin) * .75)
    if big:
        second = modal(.8, [(52, .26, 1.0), (104, .2, .5), (196, .13, .8), (262, .1, .7), (335, .08, .5)], .002)
        second = unit(second) + unit(bp(noise(.8), 180, 1600) * env(.8, .002, .07)) * .8
        second += unit(bp(noise(.8), 300, 1600) * env(.8, .002, .11)) * .8
        x += mix(d, (.11, second, .85))
    x = x + .9 * bp(x, 320, 2600)
    # 한 방의 모양: 처음이 가장 크고 빠르게 빠진다 (눌러 붙은 굉음이 되지 않게)
    shape = curve(d, [(0, 1), (.04, .95), (.15, .6), (.35, .36), (.7, .2), (d, .08)] if not big else
                  [(0, 1), (.09, .85), (.12, 1), (.3, .6), (.6, .34), (1.0, .2), (d, .08)])
    x = np.tanh(unit(x * shape) * (2.0 if not big else 2.1))
    # 5) 흩어지는 부스러기
    deb = np.zeros(N(d))
    n_deb = 30 if not big else 46
    for i in range(n_deb):
        at = .11 + (d - .42) * RNG.beta(1.25, 2.6)
        g = RNG.uniform(.35, 1) * np.exp(-(at - .1) / (.5 * s))
        deb += mix(d, (at, crumb_hit(float(np.exp(RNG.uniform(np.log(650), np.log(3600))))), g))
    x = x + deb * .2
    x = room(x, .2 if not big else .25, .3 if not big else .42, 1.4, 2600)
    return fade_end(hp(x, 32), .35 if not big else .45)


def squeak(k):
    d = [0.19, 0.27, 0.23][k]
    cont = [
        [(0, 640), (.035, 1120), (.09, 1240), (d, 830)],          # 뾱
        [(0, 430), (.07, 500), (.14, 760), (.21, 1050), (d, 900)],  # 뿌익
        [(0, 920), (.03, 760), (.09, 690), (.13, 980), (d, 1150)],  # 삐꾹
    ][k]
    t = T(d)
    f = curve(d, cont, True) * (1 + .012 * lp(noise(d), 40) * 5)
    ph = phase(f)
    reed = np.zeros_like(t)
    for h in range(1, 10):
        if h * f.max() < SR * .45:
            reed += np.sin(h * ph + h * h * .3) / h ** 1.1
    # 고무 주머니의 고정 공명 두 개 — 목소리처럼 움직이지 않는다
    body = reed * .45 + res(reed, 1500, 3.5) * 1.0 + res(reed, 3100, 5) * .6
    e = [
        [(0, 0), (.004, .6), (.03, 1), (.11, .85), (d, 0)],
        [(0, 0), (.006, .5), (.06, .45), (.09, .2), (.14, .9), (.21, 1), (d, 0)],
        [(0, 0), (.004, .8), (.07, .5), (.1, .25), (.13, .95), (.19, .8), (d, 0)],
    ][k]
    air = sweep(noise(d), [(0, 2200), (d, 3800)], 1.0, "bp")
    press = lp(noise(d), 450) * env(d, .001, .016)
    x = unit(body) * curve(d, e) + unit(air) * curve(d, e) * .13 + unit(press) * .4
    return fade_end(room(x, .1, .07, .6, 6000), .025)


def fly():
    d = 0.52
    t = T(d)
    rate = curve(d, [(0, 24), (d, 13)])
    flut = (0.5 + 0.5 * np.sin(phase(rate) - np.pi / 2)) ** 1.6
    wind = sweep(noise(d), [(0, 550), (.18, 1700), (.34, 2700), (d, 1400)], 2.2, "bp")
    f = curve(d, [(0, 480), (.3, 1250), (d, 940)], True) * (1 + .045 * np.sin(phase(rate)))
    tone = np.sin(phase(f)) + .15 * np.sin(2 * phase(f))
    e = curve(d, [(0, 0), (.008, .6), (.09, 1), (.3, .75), (d, 0)])
    whap = lp(noise(d), 1500) * env(d, .0008, .018)
    x = (unit(wind) * (.2 + .8 * flut) + tone * .24 * (.35 + .65 * flut)) * e + unit(whap) * .5
    return fade_end(room(x, .14, .12), .08)


def land():
    d = 0.24
    f = curve(d, [(0, 190), (.03, 118), (d, 82)], True)
    thump = np.sin(phase(f)) * env(d, .0015, .042)
    felt = lp(noise(d), 620) * env(d, .0008, .026)
    mid = modal(d, [(236, .03, 1), (352, .022, .6)], .001)
    rustle = bp(noise(d), 1400, 4800) * env(d, .002, .022)
    hop = mix(d, (.105, unit(lp(noise(.07), 800) * env(.07, .001, .016)), 1), (.105, modal(.07, [(150, .022, 1)], .001), .8))
    x = thump * .9 + unit(felt) * .85 + mid * .45 + unit(rustle) * .2 + hop * .26
    return fade_end(room(x, .1, .06, .5, 2500), .04)


def crumbs():
    d = 0.72
    x = np.zeros(N(d))
    times = [0.0, .055, .098, .17, .205, .29, .335, .43, .52, .575]
    for i, at in enumerate(times):
        f = float(np.exp(RNG.uniform(np.log(520), np.log(1700))))
        g = (1 - .6 * i / len(times)) * RNG.uniform(.65, 1)
        x += mix(d, (at + RNG.uniform(0, .008), crumb_hit(f, .07), g))
        if i % 3 == 0:  # 톡 튄 것이 한 번 더
            x += mix(d, (at + .033, crumb_hit(f * 1.15, .05), g * .35))
    x += unit(bp(noise(d), 1500, 5000) * curve(d, [(0, 1), (.3, .4), (d, 0)])) * .025
    return fade_end(room(x, .13, .1, .7, 3500), .09)


def marimba(f, d, decay=.13, hard=1.0):
    m = modal(d, [(f, decay, 1.0), (f * 1.003, decay * .8, .25), (f * 3.93, decay * .22, .30),
                  (f * 9.2, decay * .08, .09 * hard)], .0012)
    mallet = lp(hp(noise(d), 600), 3500) * env(d, .0003, .0035)
    tube = modal(d, [(f, decay * 1.5, .22)], .012)
    return m + unit(mallet) * .2 * hard + tube


def count():
    d = 0.17
    return fade_end(room(marimba(523.25, d, .07), .1, .05, .4, 6000), .045)


def brass(f, d, vib=0.0):
    t = T(d)
    x = np.zeros_like(t)
    bright = curve(d, [(0, 1.2), (.035, 7.5), (.12, 5), (d, 3.5)])   # 열렸다 살짝 닫히는 밝기
    for det in (-.0045, 0.0007, .005):
        fr = f * (1 + det) * (1 - .025 * np.exp(-t / .022)) * (1 + vib * np.sin(2 * np.pi * 5.8 * t) * np.clip((t - .12) / .2, 0, 1))
        ph = phase(fr) + RNG.uniform(0, 6.28)
        for h in range(1, 15):
            if h * f < 9000:
                x += np.sin(h * ph) / h ** .75 / (1 + (h / bright) ** 4)
    x = x + res(x, 1250, 3) * .7            # 작은 놋쇠 나팔의 콧소리
    e = curve(d, [(0, 0), (.014, 1), (.07, .78), (max(d - .09, .08), .68), (d, 0)])
    breath = bp(noise(d), 1500, 5000) * env(d, .002, .02)
    return unit(x) * e + unit(breath) * .09


def fanfare():
    d = 0.95
    drum = lambda: unit(modal(.25, [(112, .07, 1), (181, .05, .6), (265, .035, .4)], .001)
                        + unit(lp(noise(.25), 1400) * env(.25, .0005, .02)) * .6)
    bell = modal(.55, [(2093, .18, 1), (3137, .12, .5), (4699, .06, .3)])
    x = mix(d,
            (0, brass(392.0, .15), .8), (0, brass(261.63, .15), .4),
            (.15, brass(523.25, .15), .85), (.15, brass(329.63, .15), .42),
            (.30, brass(659.25, .55, .006), 1.0), (.30, brass(523.25, .55, .005), .5), (.30, brass(392.0, .55, .004), .45),
            (0, drum(), .45), (.15, drum(), .35), (.30, drum(), .7),
            (.30, bell, .13))
    x = np.tanh(x * 0.9)
    return fade_end(room(x, .2, .22, 1.2, 5200), .14)


def miss():
    d = 0.42
    air = sweep(noise(d), [(0, 4200), (.05, 2400), (.18, 900), (d, 280)], .9, "lp")
    air *= curve(d, [(0, 0), (.003, .7), (.03, 1), (.09, .5), (.14, .72), (.3, .3), (d, 0)])
    f = curve(d, [(0, 330), (.1, 235), (d, 118)], True) * (1 + .05 * np.sin(2 * np.pi * 27 * T(d)))
    ph = phase(f)
    sag = np.sin(ph) + .45 * np.sin(2 * ph) + .2 * np.sin(3 * ph)
    sag *= curve(d, [(0, 0), (.02, .7), (.12, 1), (.32, .45), (d, 0)])
    puf = lp(noise(d), 380) * env(d, .002, .03)
    x = unit(air) * .8 + unit(sag) * .42 + unit(puf) * .55
    return fade_end(room(x, .1, .1, .7, 2600), .07)


def boing():
    d = 0.56
    f = 880.0
    bell = modal(d, [(f, .17, 1), (f * 1.0055, .15, .55), (f * 2.32, .085, .45), (f * 2.337, .07, .2),
                     (f * 4.25, .04, .22), (f * 6.63, .018, .1)], .0008)
    # 살짝 '휘어' 감아 도는 느낌: 아주 작은 음정 흔들림이 있는 배음 하나
    wob = np.sin(phase(f * 0.5 * (1 + .03 * np.sin(2 * np.pi * 9 * T(d)) * np.exp(-T(d) / .2)))) * env(d, .004, .14)
    ting = hp(noise(d), 4000) * env(d, .0002, .002)
    x = bell + wob * .28 + unit(ting) * .12
    return fade_end(room(x, .26, .25, 1.3, 7000), .14)


# ---------------------------------------------------------------- bgm
BPM, BARS = 100, 8
BEAT = 60.0 / BPM
L = N(BARS * 4 * BEAT)          # 19.2초 = 846720 표본


def midi(m):
    return 440.0 * 2 ** ((m - 69) / 12)


def pluck(f, d, bright=0.5, decay=0.996):
    """카플러스-스트롱 (분수 지연)."""
    period = SR / f - 0.5
    n0 = int(period)
    fr = period - n0
    exc = np.zeros(N(d))
    burst = lp(RNG.uniform(-1, 1, n0 + 2), 900 + 6000 * bright, 1)
    burst -= burst.mean()
    burst -= np.roll(burst, int(n0 * .18))      # 뜯는 자리
    exc[:len(burst)] = burst
    a = np.zeros(n0 + 3)
    a[0] = 1
    a[n0] -= decay * .5 * (1 - fr)
    a[n0 + 1] -= decay * .5 * (1 - fr) + decay * .5 * fr
    a[n0 + 2] -= decay * .5 * fr
    y = signal.lfilter([1], a, exc)
    y = y + res(y, 210, 2.5) * .5 + res(y, 430, 3) * .3      # 울림통
    return fade_end(unit(y), min(.08, d / 3))


def bgm():
    bus = np.zeros((2, L))

    def put(beat, x, g, pan=0.0, jitter=True):
        at = int(round(beat * BEAT * SR)) + (int(RNG.integers(-120, 121)) if jitter else 0)
        idx = (at + np.arange(len(x))) % L          # 꼬리는 앞으로 감긴다 → 이음매 없음
        th = (pan + 1) * np.pi / 4
        np.add.at(bus[0], idx, x * g * np.cos(th))
        np.add.at(bus[1], idx, x * g * np.sin(th))

    # C - Am - F - G - C - Em - F - G
    chords = [(48, [60, 64, 67, 72]), (45, [57, 60, 64, 69]), (41, [57, 60, 65, 69]), (43, [59, 62, 67, 71]),
              (48, [60, 64, 67, 72]), (40, [59, 64, 67, 71]), (41, [57, 60, 65, 69]), (43, [59, 62, 65, 67])]
    pattern = [0, 2, 1, 2, 3, 2, 1, 2]
    melody = [  # (마디 안 박, 음, 길이 박)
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
            acc = 1.0 if i % 4 == 0 else (.72 if i % 2 == 0 else .55)
            swing = .06 if i % 2 else 0
            put(b0 + i * .5 + swing, pluck(midi(notes[p]), 1.3, .35), .30 * acc, -0.45)
        put(b0, pluck(midi(root), 1.8, .12, .998), .62, -0.05)
        put(b0 + 2, pluck(midi(root + 7), 1.3, .12, .997), .42, 0.05)
        put(b0 + 3.5, pluck(midi(root + 7), .5, .1, .995), .2, 0.05)
        for beat, m, ln in melody[bar]:
            put(b0 + beat, marimba(midi(m), min(ln * BEAT + .35, 1.2), .16 + .07 * ln, .6), .27, 0.38)
        # 낮은 북: 1박·3박, 마디 끝 살짝
        for beat, g in [(0, .5), (2, .34), (3.5, .14)]:
            d = .45
            f = curve(d, [(0, 135), (.04, 92), (d, 74)], True)
            drum = np.sin(phase(f)) * env(d, .002, .11) + modal(d, [(178, .05, .35), (262, .03, .2)], .001) \
                + unit(lp(noise(d), 900) * env(d, .001, .012)) * .22
            put(b0 + beat, fade_end(drum, .08), g * .55, 0.0, False)
        for i in range(8):      # 솜 셰이커
            d = .09
            sh = unit(bp(noise(d), 3500, 8500) * env(d, .012, .018))
            put(b0 + i * .5 + (.06 if i % 2 else 0), sh, .022 if i % 2 == 0 else .042, .2)
        if bar % 2 == 1:        # 밤하늘 방울
            put(b0 + 3, fade_end(modal(1.4, [(midi(notes[-1] + 24), .35, 1), (midi(notes[-1] + 24) * 2.76, .09, .25)], .002), .3), .035, -0.7 if bar % 4 == 1 else 0.7)
        # 멀리 깔리는 숨 (화음 패드)
        d = 4 * BEAT + .5
        t = T(d)
        pad = sum(np.sin(2 * np.pi * midi(n) * (1 + det) * t + RNG.uniform(0, 6.28))
                  for n in notes[:3] for det in (-.003, .003))
        pad = pad * curve(d, [(0, 0), (.6, 1), (4 * BEAT - .1, .8), (d, 0)])
        put(b0, pad / 6, .085, 0.0, False)

    # 원형 잔향 (주기 신호 그대로)
    out = np.zeros_like(bus)
    for ch in range(2):
        n = N(1.3)
        t = np.arange(n) / SR
        ir = lp(RNG.standard_normal(n), 3200) * np.exp(-t / .32) * np.clip((t - .018) / .03, 0, 1)
        ir /= np.sqrt(np.sum(ir ** 2))
        wet = np.fft.irfft(np.fft.rfft(bus[ch]) * np.fft.rfft(ir, L), L)
        y = bus[ch] + .24 * wet
        y3 = np.tile(y, 3)          # 필터도 주기적으로
        y3 = lp(hp(y3, 55), 9500, 1)
        out[ch] = y3[L:2 * L]
    return out


# ---------------------------------------------------------------- 측정·저장
def kweight(x):
    """BS.1770 K 가중 (44.1k 로 다시 설계)."""
    def shelf(f0, g, q):
        K = np.tan(np.pi * f0 / SR)
        Vh = 10 ** (g / 20)
        Vb = Vh ** 0.4996667741545416
        a0 = 1 + K / q + K * K
        return ([(Vh + Vb * K / q + K * K) / a0, 2 * (K * K - Vh) / a0, (Vh - Vb * K / q + K * K) / a0],
                [1, 2 * (K * K - 1) / a0, (1 - K / q + K * K) / a0])

    def rlb(f0, q):
        K = np.tan(np.pi * f0 / SR)
        a0 = 1 + K / q + K * K
        return [1, -2, 1], [1, 2 * (K * K - 1) / a0, (1 - K / q + K * K) / a0]

    b, a = shelf(1681.974450955533, 3.999843853973347, 0.7071752369554196)
    y = signal.lfilter(b, a, x, axis=-1)
    b, a = rlb(38.13547087602444, 0.5003270373238773)
    return signal.lfilter(b, a, y, axis=-1)


def loudness(x):
    """400ms 창 최대 (짧은 소리는 0 을 덧대어) — 게임 효과음 크기 비교용."""
    x = np.atleast_2d(x)
    y = kweight(np.concatenate([x, np.zeros((x.shape[0], N(.4)))], axis=1))
    e = np.sum(y ** 2, axis=0)
    c = np.concatenate([[0], np.cumsum(e)])
    w = N(.4)
    m = np.max(c[w:] - c[:-w]) / w
    return -0.691 + 10 * np.log10(m + 1e-12)


def integrated(x):
    y = kweight(x)
    w, h = N(.4), N(.1)
    z = np.array([np.sum(np.mean(y[:, i:i + w] ** 2, axis=1)) for i in range(0, y.shape[1] - w + 1, h)])
    l = -0.691 + 10 * np.log10(z + 1e-12)
    z = z[l > -70]
    rel = -0.691 + 10 * np.log10(z.mean()) - 10
    z = z[-0.691 + 10 * np.log10(z) > rel]
    return -0.691 + 10 * np.log10(z.mean())


def limit(x, ceil):
    """앞보기 리미터."""
    a = np.max(np.abs(np.atleast_2d(x)), axis=0)
    need = np.minimum(1.0, ceil / (a + 1e-12))
    from scipy.ndimage import minimum_filter1d, uniform_filter1d
    g = minimum_filter1d(need, N(.008))
    g = uniform_filter1d(g, N(.004))
    return x * np.minimum(g, need)


def level(x, target, ceil_db, is_bgm=False):
    meas = integrated if is_bgm else loudness
    ceil = 10 ** (ceil_db / 20)
    g = 10 ** ((target - meas(x)) / 20)
    for _ in range(5):
        y = limit(x * g, ceil)
        err = target - meas(y)
        if abs(err) < .15:
            break
        g *= 10 ** (min(err, 3) / 20)
    return limit(x * g, ceil)


def write_wav(path, x):
    x = np.atleast_2d(x)
    d = (np.clip(x.T, -1, 1) * 32767).round().astype("<i2")
    with wave.open(path, "wb") as w:
        w.setnchannels(x.shape[0])
        w.setsampwidth(2)
        w.setframerate(SR)
        w.writeframes(d.tobytes())


def decode(path, ch, raw=False):
    cmd = [FFMPEG, "-v", "error"] + (["-flags2", "+skip_manual"] if raw else []) + \
          ["-i", path, "-f", "f32le", "-ac", str(ch), "-ar", str(SR), "-"]
    b = subprocess.run(cmd, check=True, capture_output=True).stdout
    return np.frombuffer(b, "<f4").reshape(-1, ch).T.astype(float)


def onset_ms(x, th_db=-46):
    a = np.max(np.abs(x), axis=0)
    i = np.argmax(a > 10 ** (th_db / 20))
    return round(i / SR * 1000, 2)


def db(v):
    return 20 * np.log10(v + 1e-12)


# name: (함수, 목표 LUFS, 천장 dBFS, 설명)
SOUNDS = [
    ("tick1", lambda: tick(0), -30, -8, "조준 톱니 한 칸 (변주 1). tick1~3 을 번갈아"),
    ("tick2", lambda: tick(1), -30, -8, "조준 톱니 (변주 2)"),
    ("tick3", lambda: tick(2), -30, -8, "조준 톱니 (변주 3)"),
    ("pull", pull, -22, -4, "당기기 시작: 고무줄·가죽 뽀드득"),
    ("launch", launch, -16.0, -2.4, "발사: 병마개 퐁 + 통 울림 + 바람"),
    ("whistle", whistle, -27, -10, "비행 휘파람 2.6초, 음이 내려감. 명중하면 30ms 로 줄여 끊을 것"),
    ("boom", lambda: explosion(1.4, False), -11.0, -2.1, "명중: 때림 + 190→55Hz 한 방 + 솜 + 부스러기"),
    ("boom2", lambda: explosion(1.8, True), -10.2, -2.1, "더 큰 명중: 두 번 울리는 한 방"),
    ("squeak1", lambda: squeak(0), -18, -4, "인형 뾱"),
    ("squeak2", lambda: squeak(1), -18, -4, "인형 뿌익"),
    ("squeak3", lambda: squeak(2), -18, -4, "인형 삐꾹"),
    ("fly", fly, -19, -4, "맞고 날아가는 휘리릭"),
    ("land", land, -20, -3, "폭신한 착지 툭 (두 번째 작은 튐 포함)"),
    ("crumbs", crumbs, -24, -5, "치즈 부스러기 툭툭"),
    ("count", count, -20, -5, "마림바 C5 한 음. playbackRate = 2^(반음/12) 로 올려 쓴다"),
    ("fanfare", fanfare, -16.0, -2.5, "잘 맞힘: 장난감 놋쇠 G-C-E"),
    ("miss", miss, -20, -4, "빗나감: 솜 푸슉"),
    ("boing", boing, -19, -5, "달을 감아 돌 때 유리종 A5"),
]
PEAK_MAX = -1.5
DELAY = 1105        # LAME 576 + 해독기 529 표본
UNTRIMMED_START = 0.065


def encode(wav, mp3, kbps, ch):
    subprocess.run([FFMPEG, "-v", "error", "-y", "-i", wav, "-map_metadata", "-1", "-id3v2_version", "0",
                    "-c:a", "libmp3lame", "-b:a", "%dk" % kbps, "-ac", str(ch), "-ar", str(SR), mp3], check=True)


CTX = 2304          # bgm 앞뒤 문맥 표본 수


def patch_gapless(path, pre, post):
    """LAME 태그의 인코더 지연·채움 값에 문맥 길이를 더해, 태그를 따르는 해독기가 정확히 L 표본을 내게 한다."""
    b = bytearray(open(path, "rb").read())
    i = b.find(b"Info", 0, 400)
    if i < 0:
        i = b.find(b"Xing", 0, 400)
    assert i >= 0, "no Info tag"
    j = i + 120 + 21
    v = int.from_bytes(b[j:j + 3], "big")
    delay, pad = (v >> 12) + pre, (v & 0xFFF) + post
    assert delay < 4096 and pad < 4096, (delay, pad)
    b[j:j + 3] = ((delay << 12) | pad).to_bytes(3, "big")
    open(path, "wb").write(b)


def spectro(sig, w=300, h=200):
    x = np.concatenate([sig, np.zeros(512)])
    nper = 1024 if len(sig) > N(.3) else 512
    hop = max(32, len(x) // w)
    frames = np.array([np.pad(x, (nper // 2, nper))[i:i + nper] for i in range(0, len(x), hop)])
    S = db(np.abs(np.fft.rfft(frames * np.hanning(nper), axis=1)) / (nper / 4))
    freqs = np.geomspace(40, 16000, h)
    fb = np.fft.rfftfreq(nper, 1 / SR)
    M = np.array([np.interp(freqs, fb, s) for s in S]).T[::-1]
    v = np.clip((M + 85) / 80, 0, 1)
    stops = np.array([[10, 8, 30], [70, 20, 110], [190, 50, 90], [250, 140, 30], [255, 245, 190]])
    rgb = np.stack([np.interp(v, np.linspace(0, 1, 5), stops[:, i]) for i in range(3)], -1)
    return Image.fromarray(rgb.astype(np.uint8)).resize((w, h), Image.BILINEAR)


def sheet(items, path):
    cw, ch, cols = 310, 300, 4
    rows = (len(items) + cols - 1) // cols
    img = Image.new("RGB", (cw * cols, ch * rows), (20, 26, 54))
    dr = ImageDraw.Draw(img)
    try:
        font = ImageFont.truetype("arial.ttf", 13)
    except OSError:
        font = ImageFont.load_default()
    for k, (name, x, info) in enumerate(items):
        ox, oy = (k % cols) * cw + 5, (k // cols) * ch + 3
        mono = x.mean(axis=0)
        dr.text((ox, oy), "%s  %dms  pk %.1f  L %.1f" % (name, info["ms"], info["peak"], info["lufs"]), font=font, fill=(255, 255, 255))
        step = max(1, len(mono) // 300)
        for i in range(min(300, len(mono) // step)):
            seg = mono[i * step:(i + 1) * step]
            dr.line([(ox + i, oy + 55 - seg.max() * 36), (ox + i, oy + 55 - seg.min() * 36)], fill=(150, 210, 255))
        img.paste(spectro(mono), (ox, oy + 94))
    img.save(path)


def main():
    global RNG
    ap = argparse.ArgumentParser()
    ap.add_argument("--work", default=os.path.join(tempfile.gettempdir(), "kaboomoon_snd"))
    work = ap.parse_args().work
    os.makedirs(work, exist_ok=True)
    os.makedirs(OUT, exist_ok=True)
    meta, items, decoded = {}, [], {}

    for idx, (name, fn, target, ceil, note) in enumerate(SOUNDS):
        RNG = np.random.default_rng(1000 + idx)
        x = fn()
        x = x - np.mean(x) * 0
        x = hp(x, 28)
        x = level(x, target, ceil)
        # 앞 공백 제거, 시작·끝 다듬기
        first = np.argmax(np.abs(x) > 10 ** (-46 / 20))
        x = x[max(0, first - N(.0003)):]
        x[:8] *= np.linspace(0, 1, 8)
        x = fade_end(x, .008)
        wav, mp3 = os.path.join(work, name + ".wav"), os.path.join(OUT, name + ".mp3")
        for _ in range(4):
            write_wav(wav, x)
            encode(wav, mp3, 96, 1)
            y = decode(mp3, 1)
            over = db(np.abs(y).max()) - (PEAK_MAX - .15)
            if over <= 0:
                break
            x = x * 10 ** (-(over + .1) / 20)
        meta[name] = entry(mp3, y, decode(mp3, 1, raw=True), loudness(y), note)
        decoded[name] = y
        items.append((name, y, meta[name]))

    RNG = np.random.default_rng(77)
    x = level(bgm(), -24.0, -5, is_bgm=True)
    wav, mp3 = os.path.join(work, "bgm.wav"), os.path.join(OUT, "bgm.mp3")
    write_wav(wav, np.concatenate([x[:, -CTX:], x, x[:, :CTX]], axis=1))
    encode(wav, mp3, 80, 2)
    patch_gapless(mp3, CTX, CTX)
    y = decode(mp3, 2)
    assert y.shape[1] == L, (y.shape[1], L)
    raw = decode(mp3, 2, raw=True)
    meta["bgm"] = entry(mp3, y, raw, integrated(y), "밤 축제 8마디 100BPM, 19.2초 반복. 아래 loop 값을 쓸 것")
    meta["bgm"]["loop"] = {"sec": L / SR, "samples": L, "untrimmedStartSec": UNTRIMMED_START,
                           "how": "decodeAudioData 결과가 19.2초면 loop=true 그대로, 더 길면(지연을 안 자르는 브라우저) "
                                  "loopStart=untrimmedStartSec, loopEnd=loopStart+19.2"}
    decoded["bgm"] = y
    items.append(("bgm", y, meta["bgm"]))

    with open(os.path.join(OUT, "snd.json"), "w", encoding="utf-8") as f:
        json.dump(meta, f, ensure_ascii=False, indent=1)
    sheet(items, os.path.join(work, "spectro.png"))
    report(meta, decoded, raw, work)


def entry(mp3, y, raw, lufs, note):
    # 태그를 무시하는 해독기에서 생기는 앞 공백 (인코더+해독기 지연)
    lead = round(DELAY / SR * 1000, 2)
    return {"ms": int(round(y.shape[1] / SR * 1000)), "peak": round(float(db(np.abs(y).max())), 2),
            "lufs": round(float(lufs), 1), "note": note, "leadMs": lead, "onsetMs": onset_ms(y),
            "bytes": os.path.getsize(mp3)}


def report(meta, dec, bgm_raw, work):
    total = sum(m["bytes"] for m in meta.values())
    print("%-8s %6s %7s %7s %7s %7s %8s %7s" % ("name", "ms", "peak", "lufs", "leadMs", "onset", "end5ms", "bytes"))
    for n, m in meta.items():
        tail = db(np.sqrt(np.mean(dec[n][:, -N(.005):] ** 2)))
        print("%-8s %6d %7.2f %7.1f %7.2f %7.2f %8.1f %7d" % (n, m["ms"], m["peak"], m["lufs"], m["leadMs"], m["onsetMs"], tail, m["bytes"]))
    print("total bytes", total, "= %.1f KB" % (total / 1024))
    # 휴대폰 스피커 흉내
    print("-- 300Hz 하이패스 뒤")
    for n in ("boom", "boom2", "launch", "fanfare"):
        z = hp(dec[n][0], 300, 4)
        print("  %-7s energy %6.2f dB  loud %6.1f  first30ms rms %6.1f" % (
            n, 10 * np.log10(np.sum(z ** 2) / SR), loudness(z), db(np.sqrt(np.mean(z[:N(.03)] ** 2)))))
    for n in ("boom", "boom2"):
        S = np.abs(np.fft.rfft(dec[n][0][:N(.6)])) ** 2
        f = np.fft.rfftfreq(N(.6), 1 / SR)
        tot = S.sum()
        print("  %s 대역 비율(0~600ms): <100 %.2f  100-150 %.2f  150-400 %.2f  400-2k %.2f  >2k %.2f" % (
            (n,) + tuple(S[(f >= a) & (f < b)].sum() / tot for a, b in [(0, 100), (100, 150), (150, 400), (400, 2000), (2000, 23000)])))
    for n in ("boom", "boom2", "launch"):
        z = dec[n][0]
        print("  %-6s 크기 모양(50ms rms dB):" % n, " ".join("%d@%.2f" % (db(np.sqrt(np.mean(z[N(a):N(a) + N(.05)] ** 2))), a)
                                                        for a in (0, .1, .2, .35, .5, .75, 1.0, 1.25) if N(a) + N(.05) < len(z)))
    # bgm 이음매
    y = dec["bgm"]
    k0 = int(round(UNTRIMMED_START * SR))
    for label, z in (("trimmed", y), ("untrimmed window", bgm_raw[:, k0:k0 + L])):
        jump = np.abs(z[:, 0] - z[:, -1]).max()
        typ = np.percentile(np.abs(np.diff(z, axis=1)), 99.9)
        a = db(np.sqrt(np.mean(z[:, -N(.05):] ** 2)))
        b = db(np.sqrt(np.mean(z[:, :N(.05)] ** 2)))
        seam = np.concatenate([z[:, -2048:], z[:, :2048]], axis=1).mean(axis=0)
        h = np.abs(hp(seam, 9000, 4))
        print("bgm %-16s len %d  seam jump %.4f (99.9%% step %.4f)  rms 50ms end %.1f / start %.1f  hf at seam %.5f vs near %.5f" % (
            label, z.shape[1], jump, typ, a, b, h[2040:2056].max(), np.percentile(h[200:1900], 99.5)))
    # 이음매의 고역 튐은 1박의 타현 때문 — 다른 마디 첫 박과 견줘 튀지 않아야 한다
    mono = np.tile(y.mean(axis=0), 2)
    bars = [np.abs(hp(mono[L + k * L // BARS - 2048:L + k * L // BARS + 2048], 9000, 4))[1900:2500].max() if k else
            np.abs(hp(mono[L - 2048:L + 2048], 9000, 4))[1900:2500].max() for k in range(BARS)]
    print("bgm 마디 첫 박 고역 최고값 (0번 = 이음매):", " ".join("%.4f" % v for v in bars))
    seam = np.concatenate([y[:, -N(1.2):], y[:, :N(1.2)]], axis=1).mean(axis=0)
    spectro(seam * 3, 900, 300).save(os.path.join(work, "bgm_seam.png"))


if __name__ == "__main__":
    main()
