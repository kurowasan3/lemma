"""立体の切断（S2a）の三角関数の固定の表を作る（計画 v3 §7・承認 A1）。配信物には入らない。
  python3 tools/solid_sin_table.py      → js/solid/geom.js に貼る 91 個の値（sin 0°〜90°）を表示
mpmath の 80 桁で sin(k°) を計算し、float() で最も近い倍精度にし、隣の2つの倍精度より真の値に近いことを確かめる。
この確認は mpmath の正しさに依る。表が正しく丸めた値であることの独立の検証は tests/solid_u1.mjs（U1、BigInt の区間演算）。
"""
import math
import mpmath

mpmath.mp.dps = 80
out = []
for k in range(91):
    tv = mpmath.sin(mpmath.mpf(k) * mpmath.pi / 180)
    c = float(tv)
    for x in (math.nextafter(c, -2.0), math.nextafter(c, 2.0)):
        assert abs(mpmath.mpf(c) - tv) < abs(mpmath.mpf(x) - tv), k
    out.append(repr(c))
print('export const SIN_TABLE = Object.freeze([')
for i in range(0, 91, 4):
    print('  ' + ', '.join(out[i:i + 4]) + ',')
print(']);')
