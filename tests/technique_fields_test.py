#!/usr/bin/env python3
"""解法カードの解説の拡張項目（v0.61.0）の検査（tools/audit_techniques.py の check_fields）を確かめる。

  python3 tests/technique_fields_test.py

1. 今の content/techniques.json のカードがすべて通る。拡張項目を書いたカードが 10 枚以上あり、単元の一覧が9つ。
2. 拡張項目を書いたカードは、典型例と誤用を持ち、公式には使える条件がある（docs/calculation-improvement-plan.md 7.3）。
3. 誤りを1つずつ入れたカードが、それぞれ誤りとして報告される（知らない項目・単元・公式・条件・典型例・誤用・段階）。
4. 書き出したデータ（data/techniques.json）に単元の一覧と拡張項目がそのまま入っている。
"""
import copy
import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / 'tools'))
from audit_techniques import check_fields  # noqa: E402

fail = passed = 0


def expect(cond, msg):
    global fail, passed
    if cond:
        passed += 1
    else:
        fail += 1
        print('FAIL', msg)


doc = json.loads((ROOT / 'content/techniques.json').read_text(encoding='utf-8'))
units = {u['id'] for u in doc.get('units', [])}
cards = doc['techniques']

# 1. 今のカード
expect(len(units) == 9, f'単元の一覧は9つ（{sorted(units)}）')
for t in cards:
    errs = check_fields(t, units)
    expect(not errs, f'{t["id"]}: {errs}')
ext = [t for t in cards if 'formula' in t or 'example' in t or 'misuse' in t]
expect(len(ext) >= 10, f'拡張項目を書いたカードが10枚以上（{len(ext)}）')

# 2. 書いたカードは一揃い
for t in ext:
    for k in ('units', 'example', 'misuse', 'stage'):
        expect(k in t, f'{t["id"]}: 拡張項目を書いたら {k} も書く')
    expect('formula' not in t or 'conditions' in t, f'{t["id"]}: 公式には使える条件を書く')

# 3. 誤りを入れる
base = copy.deepcopy(next(t for t in cards if t['id'] == 'square'))
BAD = {
    '知らない項目': lambda t: t.update(mistakes=[]),
    '単元が一覧に無い': lambda t: t.update(units=['geometry']),
    '単元が空': lambda t: t.update(units=[]),
    '単元の重複': lambda t: t.update(units=['poly', 'poly']),
    '公式が空': lambda t: t.update(formula='  '),
    '公式の $ が対でない': lambda t: t.update(formula='$a^2'),
    '条件が文字列でない': lambda t: t.update(conditions=[1]),
    '条件が空の並び': lambda t: t.update(conditions=[]),
    '典型例に答えが無い': lambda t: t['example'].pop('a'),
    '典型例に知らない項目': lambda t: t['example'].update(hint='x'),
    '典型例の手順が文字列でない': lambda t: t['example'].update(steps=[{'x': 1}]),
    '誤用に理由が無い': lambda t: t.update(misuse=[{'wrong': '$x$'}]),
    '誤用が並びでない': lambda t: t.update(misuse={'wrong': '$x$', 'why': 'y'}),
    '段階が範囲外': lambda t: t.update(stage=4),
    '段階が整数でない': lambda t: t.update(stage=1.5),
    '段階が真偽値': lambda t: t.update(stage=True),
}
for name, f in BAD.items():
    t = copy.deepcopy(base)
    f(t)
    expect(check_fields(t, units), f'誤りとして報告されない：{name}')
expect(not check_fields(copy.deepcopy(base), units), '元のカードは通る')
plain = {k: v for k, v in base.items() if k not in ('units', 'formula', 'conditions', 'example', 'misuse', 'stage')}
expect(not check_fields(plain, units), '拡張項目は省略できる')

# 4. 書き出したデータ
data = json.loads((ROOT / 'data/techniques.json').read_text(encoding='utf-8'))
expect({u['id'] for u in data.get('units', [])} == units, 'data/techniques.json に単元の一覧がある（python3 tools/build_app_data.py）')
dts = {t['id']: t for t in data['techniques']}
for t in ext:
    for k in ('units', 'formula', 'conditions', 'example', 'misuse', 'stage'):
        if k in t:
            expect(dts[t['id']].get(k) == t[k], f'{t["id"]}: data に {k} がそのまま入っていない')

print(f'technique_fields: {passed} passed, {fail} failed')
sys.exit(1 if fail else 0)
