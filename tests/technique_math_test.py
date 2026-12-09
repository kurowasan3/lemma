#!/usr/bin/env python3
"""解法カードに書いた公式・条件を、具体例と境界の場合で確かめる（rotation-volume・euclid・de-moivre・recurrence）。

数値やSymPyの計算で確かめられるのは「書いた例が正しいこと」と「条件を外すと実際に崩れること」まで。
公式が一般に正しいことの証明ではない（証明の要点は docs/techniques-audit.md 第14章）。
"""
import json
import math
import sys
from fractions import Fraction
from pathlib import Path

import sympy as sp

ROOT = Path(__file__).resolve().parent.parent
T = {t['id']: t for t in json.loads((ROOT / 'content/techniques.json').read_text(encoding='utf-8'))['techniques']}
bad, n = [], 0


def expect(cond, msg):
    global n
    n += 1
    if not cond:
        bad.append(msg)


x, t, y = sp.symbols('x t y', real=True)


# 1. rotation-volume：切り口の合併を数値で数えた体積と、公式の値を比べる
def vol_x_axis(cuts, a, b, steps=4000):
    """x 軸のまわり。cuts(x) は切り口（y の区間の並び）。軸の片側に折り返して合併し、円環の面積を足す"""
    total = 0.0
    for k in range(steps):
        xv = a + (b - a) * (k + 0.5) / steps
        ivs = []
        for lo, hi in cuts(xv):
            ivs.append((0.0, max(-lo, hi)) if lo < 0 < hi else (min(abs(lo), abs(hi)), max(abs(lo), abs(hi))))
        ivs.sort()
        merged = []
        for lo, hi in ivs:
            if merged and lo <= merged[-1][1]:
                merged[-1] = (merged[-1][0], max(merged[-1][1], hi))
            else:
                merged.append((lo, hi))
        total += sum(math.pi * (hi * hi - lo * lo) for lo, hi in merged)
    return total * (b - a) / steps


def close(a, b, tol=1e-3):
    return abs(float(a) - float(b)) < tol


rv = T['rotation-volume']
disk = sp.pi * sp.integrate(x**4, (x, 0, 1))
expect(close(disk, vol_x_axis(lambda v: [(0, v * v)], 0, 1)), 'rotation-volume：円盤法（y=x^2）')
washer = sp.pi * sp.integrate(x**2 - x**4, (x, 0, 1))
expect(close(washer, vol_x_axis(lambda v: [(v * v, v)], 0, 1)), 'rotation-volume：円環法（x^2≦y≦x）')
# 典型例：軸をまたぐ図形。円環法の式は 0 になり誤り、正しくは 7π/12
cross = 2 * sp.pi * sp.integrate((1 - t)**2, (t, 0, sp.Rational(1, 2)))
expect(sp.simplify(cross - sp.Rational(7, 12) * sp.pi) == 0, 'rotation-volume：典型例の答えは 7π/12')
expect(close(cross, vol_x_axis(lambda v: [(v - 1, v)], 0, 1)), 'rotation-volume：典型例を数値で確かめる')
expect(sp.pi * sp.integrate(x**2 - (x - 1)**2, (x, 0, 1)) == 0, 'rotation-volume：誤用1（円環法の式）は 0 になる')
expect(r'\frac{7}{12}\pi' in rv['example']['a'], 'rotation-volume：カードの典型例の答え')
# 誤用2：軸から離れた2つの部分。外側だけ（9π）は誤り、正しくは 23π/4
apart = sp.pi * ((2**2 - 1**2) + (3**2 - sp.Rational(25, 4)))
expect(apart == sp.Rational(23, 4) * sp.pi and close(apart, vol_x_axis(lambda v: [(1, 2), (-3, -2.5)], 0, 1)),
       'rotation-volume：誤用2（離れた2部分）は 23π/4')
expect(not close(9 * sp.pi, apart), 'rotation-volume：外側の曲線だけの 9π とは違う')
# 誤用3：y 軸をまたぐ図形に円筒殻法をそのまま使うと二重に数える
wrong = 2 * sp.pi * sp.integrate(sp.Abs(x) * (1 - x**2), (x, -1, 1))
right = 2 * sp.pi * sp.integrate(x * (1 - x**2), (x, 0, 1))
by_y = sp.pi * sp.integrate(1 - y, (y, 0, 1))  # y で積分（x^2=1-y）
expect(wrong == sp.pi and right == by_y == sp.pi / 2, 'rotation-volume：誤用3（円筒殻法の二重計上）')
# 円筒殻法と y での積分が一致する例：0≦y≦x-x^2
shell = 2 * sp.pi * sp.integrate(t * (t - t**2), (t, 0, 1))
x1, x2 = (1 - sp.sqrt(1 - 4 * y)) / 2, (1 + sp.sqrt(1 - 4 * y)) / 2
expect(sp.simplify(shell - sp.pi * sp.integrate(sp.expand(x2**2 - x1**2), (y, 0, sp.Rational(1, 4)))) == 0,
       'rotation-volume：円筒殻法と y での積分が一致する')
# 回転軸が y=-1：半径は |y-(-1)|
expect(close(sp.pi * sp.integrate((x**2 + 1)**2 - 1, (x, 0, 1)), vol_x_axis(lambda v: [(1, v * v + 1)], 0, 1)),
       'rotation-volume：軸が y=k のとき')
for f in ('summary', 'essence', 'cue', 'caution'):
    expect(rv[f].strip(), f'rotation-volume：{f} が空')
expect(len(rv.get('conditions', [])) >= 4 and len(rv.get('misuse', [])) >= 3, 'rotation-volume：使える条件と誤用を書く')


# 2. euclid：ax+by=c の整数解（gcd の条件・一般解）。a,b が同時に 0 でないこと
def egcd(a, b):
    if b == 0:
        return (abs(a), (1 if a >= 0 else -1), 0)
    g, u, v = egcd(b, a % b)
    return g, v, u - (a // b) * v


for a in range(-7, 8):
    for b in range(-7, 8):
        if a == 0 and b == 0:
            continue
        g, u, v = egcd(a, b)
        expect(g == math.gcd(a, b) and a * u + b * v == g, f'euclid：互除法で ax+by=g（{a},{b}）')
        for c in range(-6, 7):
            has = any(a * p + b * q == c for p in range(-20, 21) for q in range(-20, 21))
            expect(has == (c % g == 0), f'euclid：解がある ⇔ g|c（{a},{b},{c}）')
            if c % g == 0:
                x0, y0 = u * c // g, v * c // g
                gen = {(x0 + b // g * k, y0 - a // g * k) for k in range(-30, 31)}
                direct = {(p, q) for p in range(-8, 9) for q in range(-8, 9) if a * p + b * q == c}
                expect(direct <= gen, f'euclid：一般解がすべての解を表す（{a},{b},{c}）')
expect(r'同時には $0$ でない' in T['euclid']['summary'], 'euclid：(a,b)≠(0,0) の条件を書く')

# 3. de-moivre：n は整数（負も）。1 の n 乗根の和は ω≠1・n≧2 で 0、ω=1 なら n
for th in (2 * math.pi / 7, 1.0, -2.3):
    for m in (-3, -1, 0, 2, 5):
        lhs = complex(math.cos(th), math.sin(th))**m
        expect(abs(lhs - complex(math.cos(m * th), math.sin(m * th))) < 1e-12, f'de-moivre：n={m}（負の整数も）')
for m in range(2, 9):
    for k in range(m):
        w = sp.exp(2 * sp.pi * sp.I * k / m)
        s = sp.nsimplify(sp.simplify(sum(w**j for j in range(m))))
        expect(s == (m if k == 0 else 0), f'de-moivre：1 の {m} 乗根 ω^{k} の和')
expect('1$ でない' in T['de-moivre']['summary'] and '整数' in T['de-moivre']['summary'], 'de-moivre：条件（整数・1でない根）を書く')


# 4. recurrence：a_{n+1}=p a_n+q。p≠1 は特性方程式、p=1 は等差、p=0 は定数列（n≧2）
def run(p, q, a1, steps=8):
    a = [Fraction(a1)]
    for _ in range(steps):
        a.append(p * a[-1] + q)
    return a


for p in (Fraction(-2), Fraction(0), Fraction(1, 2), Fraction(1), Fraction(3)):
    for q in (Fraction(0), Fraction(5), Fraction(-1, 3)):
        seq = run(p, q, 2)
        for k, an in enumerate(seq, start=1):
            if p == 1:
                want = 2 + (k - 1) * q
            elif p == 0:
                want = 2 if k == 1 else q
            else:
                al = q / (1 - p)
                want = al + (2 - al) * p**(k - 1)
            expect(an == want, f'recurrence：p={p},q={q},n={k}')
# a_{n+1}=p a_n+f(n) を p^{n+1} で割ると階差の形（p≠0）
for p in (Fraction(2), Fraction(-3)):
    a = [Fraction(1)]
    for k in range(1, 8):
        a.append(p * a[-1] + k * k)  # f(n)=n^2
    b = [a[k] / p**(k + 1) for k in range(len(a))]
    expect(all(b[k + 1] - b[k] == Fraction((k + 1)**2) / p**(k + 2) for k in range(len(a) - 1)), f'recurrence：p^(n+1) で割る（p={p}）')
# 逆数型 a_{n+1}=a_n/(r a_n+s)：1/a_{n+1}=s/a_n+r（a_n≠0）
a = [Fraction(1, 2)]
for _ in range(6):
    a.append(a[-1] / (3 * a[-1] + 2))
expect(all(1 / a[k + 1] == 2 / a[k] + 3 for k in range(6)), 'recurrence：逆数をとると1次の漸化式')
expect('p\\neq1' in T['recurrence']['summary'] or 'p\\ne1' in T['recurrence']['summary'], 'recurrence：p≠1 の条件を書く')

# 5. fig-area：2円の共通部分（典型例）・弓形の式（θ>π でも成り立つ）・扇形はラジアン・三角形の公式どうしの一致
fa = T['fig-area']
lens = 2 * (sp.Rational(1, 2) * 4 * (2 * sp.pi / 3 - sp.sin(2 * sp.pi / 3)))
expect(sp.simplify(lens - (sp.Rational(8, 3) * sp.pi - 2 * sp.sqrt(3))) == 0 and r'\frac{8\pi}3-2\sqrt3' in fa['example']['a'], 'fig-area：典型例の答え')
# 数値：半径2・中心間2の2円の共通部分を格子で数える
N = 1200
cnt = sum(1 for a in range(N) for b in range(N)
          if ((xx := 2 * (a + .5) / N) ** 2 + (yy := -2 + 4 * (b + .5) / N) ** 2 <= 4) and ((xx - 2) ** 2 + yy ** 2 <= 4))
expect(abs(cnt * (2 / N) * (4 / N) - float(lens)) < 2e-3, 'fig-area：共通部分の面積を数値で確かめる')
for th in (0.7, 2.0, 3.5, 5.5):  # 弓形 = 中心から見て角 θ の部分。θ>π では扇形＋三角形
    seg = 0.5 * th - 0.5 * math.sin(th)          # r=1
    tri = 0.5 * abs(math.sin(th))
    want = 0.5 * th - tri if th <= math.pi else 0.5 * th + tri
    expect(abs(seg - want) < 1e-12, f'fig-area：弓形の式（θ={th}）')
expect(abs(0.5 * math.pi / 3 - math.pi / 6) < 1e-15, 'fig-area：扇形はラジアン（誤用2）')
for (x1, y1, x2, y2) in ((3, 1, 1, 2), (-2, 5, 4, -1), (1.5, 0, 0.3, 2.2)):
    s1 = 0.5 * abs(x1 * y2 - x2 * y1)
    s2 = 0.5 * math.sqrt((x1 * x1 + y1 * y1) * (x2 * x2 + y2 * y2) - (x1 * x2 + y1 * y2) ** 2)
    ang = math.acos((x1 * x2 + y1 * y2) / math.hypot(x1, y1) / math.hypot(x2, y2))
    s3 = 0.5 * math.hypot(x1, y1) * math.hypot(x2, y2) * math.sin(ang)
    expect(abs(s1 - s2) < 1e-9 and abs(s1 - s3) < 1e-9, f'fig-area：三角形の公式どうし（{x1},{y1},{x2},{y2}）')
# S=rs：3辺 5,6,7（I-TRI-100）
a_, b_, c_ = 5, 6, 7
s_ = (a_ + b_ + c_) / 2
S_ = math.sqrt(s_ * (s_ - a_) * (s_ - b_) * (s_ - c_))
expect(abs(S_ - 6 * math.sqrt(6)) < 1e-12 and abs(S_ / s_ - 2 * math.sqrt(6) / 3) < 1e-12, 'fig-area：S=rs（3辺 5,6,7）')
# 誤用1：AB=3, BC=4, ∠A=60° のとき、間の角 B での面積は 1/2·3·4·sin60° と違う
ac = (3 + math.sqrt(37)) / 2
expect(abs(16 - (9 + ac * ac - 3 * ac)) < 1e-9, 'fig-area：誤用1 の三角形がある')
expect(abs(0.5 * 3 * ac * math.sin(math.pi / 3) - 0.5 * 3 * 4 * math.sin(math.pi / 3)) > 0.1, 'fig-area：誤用1 の値は違う')

# 6. term-max：典型例（k=5）・比 =1 で2つ並ぶ例（n=7,8）・二項分布の最頻値の式・負の項で比を読む誤り
tm = T['term-max']
def argmax_all(vals):
    m = max(vals)
    return [i for i, v in enumerate(vals) if v == m]
Pk = [Fraction(math.comb(30, k)) * Fraction(1, 6) ** k * Fraction(5, 6) ** (30 - k) for k in range(31)]
expect(argmax_all(Pk) == [5] and tm['example']['a'] == '$k=5$', 'term-max：典型例の答えは k=5')
expect(all((Pk[k + 1] > Pk[k]) == (k < Fraction(25, 6)) for k in range(30)), 'term-max：比>1 ⇔ k<25/6')
pn = {n: Fraction(12 * n * (n - 1), (n + 4) * (n + 3) * (n + 2)) for n in range(2, 40)}
mx = max(pn.values())
expect(sorted(n for n, v in pn.items() if v == mx) == [7, 8], 'term-max：誤用2（p_7=p_8 が最大）')
for n_ in range(1, 25):
    for p_ in (Fraction(1, 6), Fraction(1, 3), Fraction(1, 2), Fraction(2, 5), Fraction(3, 7)):
        P_ = [Fraction(math.comb(n_, k)) * p_ ** k * (1 - p_) ** (n_ - k) for k in range(n_ + 1)]
        c = (n_ + 1) * p_
        want = [int(c) - 1, int(c)] if c.denominator == 1 and 1 <= c <= n_ else [math.floor(c)]
        if c.denominator == 1 and c == n_ + 1:
            want = [n_]
        expect(argmax_all(P_) == want, f'term-max：二項分布の最頻値（n={n_}, p={p_}）')
        expect(all((P_[k + 1] > P_[k]) == (k < c - 1) for k in range(n_)), f'term-max：比>1 ⇔ k<(n+1)p-1（n={n_}, p={p_}）')
a_ = [-8, -4, -2, -1]   # 負の項：比は 1/2 < 1 なのに増加している
expect(all(a_[i + 1] / a_[i] < 1 and a_[i + 1] > a_[i] for i in range(3)), 'term-max：負の項では比で増減を読めない（誤用3）')

print(f'technique_math: {n - len(bad)} passed, {len(bad)} failed')
for m in bad[:30]:
    print('  FAIL', m)
sys.exit(1 if bad else 0)
