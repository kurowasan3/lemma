#!/usr/bin/env python3
"""tools/new_to_xlsx.py：管理表の見出しで書き出す・ID は台帳の次から・分野が分からないときは止まる"""
import sys
import tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / 'tools'))
import openpyxl  # noqa: E402
import new_to_xlsx as N  # noqa: E402
from import_xlsx import HEADERS  # noqa: E402

fail = 0


def ok(cond, msg):
    global fail
    print(('✓ ' if cond else '✗ ') + msg)
    if not cond:
        fail += 1


item = {'tid': 'N1', 'subject': '数II', 'field': '微分法・積分法', 'level': 2, 'minutes': 8, 'theme': '面積',
        'q': '$y=x^2$ と $y=x$ で囲まれた部分の面積を求めよ．', 'answer': '$\\dfrac16$', 'solution': '…', 'idea': '…',
        'tags': '面積', 'input': '1/6'}
ledger = set((ROOT / 'tests/golden/ids.txt').read_text(encoding='utf-8').split()) | set((ROOT / 'tests/golden/hidden.txt').read_text(encoding='utf-8').split())
last = max(int(x.rsplit('-', 1)[1]) for x in ledger if x.startswith('II-CAL-'))

head, rows, ids = N.build([item, {**item, 'tid': 'N2'}], today='2026-12-25')
ok(head == list(HEADERS), '見出しが管理表（import_xlsx.HEADERS）と同じ順')
ok(ids == [f'II-CAL-{last + 1:03d}', f'II-CAL-{last + 2:03d}'], f'ID は台帳の次から振る（{ids}）')
ok(not (set(ids) & ledger), 'ID が台帳の ID と重ならない')
col = {v: i for i, v in enumerate(HEADERS.values())}
r = rows[0]
ok(r[col['q']] == item['q'] and r[col['input']] == '1/6' and r[col['level']] == 2, '問題文・入力用の答え・難易度をそのまま入れる')
ok(r[col['method']] == '独自作成' and r[col['memo']] == '下書き N1' and r[col['verified']] == '' and r[col['v3']] == '', '作成方法・メモを入れ、検証の列は空')

from xlsx_to_content import read_sheet  # noqa: E402

with tempfile.TemporaryDirectory() as d:
    import json
    a, b, out = Path(d) / 'a.json', Path(d) / 'b.json', Path(d) / 'out.xlsx'
    a.write_text(json.dumps([item], ensure_ascii=False), encoding='utf-8')
    b.write_text(json.dumps([{**item, 'tid': 'N3', 'minutes': None, 'idea': '', 'input': '=1/6'}], ensure_ascii=False), encoding='utf-8')
    N.main(['', str(a), str(b), str(out)])
    ws = openpyxl.load_workbook(out)['問題一覧']
    ok([c.value for c in ws[1]] == list(HEADERS), '書き出した Excel の見出しが管理表と同じ（シート「問題一覧」）')
    recs = read_sheet(out)   # 取り込み（xlsx_to_content）と同じ読み方
    ok([r['id'] for r in recs] == [f'II-CAL-{last + 1:03d}', f'II-CAL-{last + 2:03d}'], '複数の JSON を渡すと、ID を続けて振る')
    r0, r1 = recs
    ok(r0['q'] == item['q'] and r0['answer'] == item['answer'] and r0['input'] == '1/6' and r0['level'] == 2 and r0['minutes'] == 8,
       '取り込みで読むと、問題文・答え・入力用の答え・難易度・時間がそのまま')
    ok(r1['input'] == '=1/6', f'「=」で始まる入力用の答えも数式にならず文字のまま（{r1["input"]!r}）')
    ok(r1['minutes'] in (None, '') and r0['verified'] in (None, ''), '空の項目は空のまま')

for bad, want in [({**item, 'field': '存在しない分野'}, 'ID の接頭辞が分かりません'), ({**item, 'input': ''}, '必須の項目がありません：input')]:
    try:
        N.build([bad])
        ok(False, f'誤りで止まる：{want}')
    except ValueError as e:
        ok(want in str(e), f'誤りで止まる：{e}')

sys.exit(1 if fail else 0)
