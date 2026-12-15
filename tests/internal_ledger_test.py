#!/usr/bin/env python3
"""非公開の内部台帳と公開の台帳の照合（tools/check_internal_ledger.py）の検査（v0.70.16）。

内部台帳そのものはリポジトリに無いので、公開の台帳 content/rights.json から同じ形の xlsx を一時フォルダに作って
照合し、ID の重複・欠け・不明 ID・区分の空欄・確度・公開状態・承認ID の食い違いを見つけられることを確かめる。
  python3 tests/internal_ledger_test.py
"""
import sys
import tempfile
from pathlib import Path

import openpyxl

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / 'tools'))
import check_internal_ledger as CI  # noqa: E402
import check_rights as CR  # noqa: E402

passed = failed = 0


def ok(c, m):
    global passed, failed
    if c:
        passed += 1
    else:
        failed += 1
        print('  FAIL ' + m)


L = CR.load_ledger()
ids = CI.ledger_ids(L)
HEAD = ['問題ID', '権利の区分（推定）', '区分の確度', '公開状態', '承認ID', '出典（確定）']


def good_rows():
    out = []
    for pid in sorted(ids):
        code, st = L.risk(pid)
        e = L.effective(pid)
        pub = e['publish'] if L.served(pid) or e['publish'] != 'audit' else 'hidden'
        out.append([pid, f'{code} 説明', '未確認' if code == 'U' else ('確認済み' if st == 'confirmed' else '推定'), pub, e.get('approval'), None])
    return out


tmp = Path(tempfile.mkdtemp(prefix='lemma-internal-'))


def errs(rows, head=HEAD):
    wb = openpyxl.Workbook()
    ws = wb.active
    ws.title = CI.SHEET
    ws.append(head)
    for r in rows:
        ws.append(r)
    f = tmp / 'x.xlsx'
    wb.save(f)
    return CI.check(CI.read_rows(f), L, ids)[0]


R = good_rows()
ok(len(R) == 5532, f'公開の台帳の ID は 5,532（{len(R)}）')
ok(errs(R) == [], '公開の台帳と同じ内容の内部台帳は照合を通る')
R = good_rows(); R.append(list(R[0]))
ok(any('重複' in e for e in errs(R)), 'ID の重複を見つける')
R = good_rows(); gone = R.pop(100)[0]
ok(any(gone in e and '行がありません' in e for e in errs(R)), '内部台帳に行の無い問題を見つける')
R = good_rows(); R.append(['ZZ-UNKNOWN-001', 'A 説明', '推定', 'hidden', None, None])
ok(any('不明な ID' in e for e in errs(R)), '内部台帳にだけある不明な ID を見つける')
R = good_rows(); R[5][1] = None
ok(any('空欄' in e for e in errs(R)), '出典の区分の空欄を見つける（分からないものは U と明示させる）')
R = good_rows(); R[5][2] = None
ok(any('確度' in e for e in errs(R)), '区分の確度の空欄を見つける')
R = good_rows(); u = next(i for i, r in enumerate(R) if r[1].startswith('U'))
R[u][2] = '推定'
ok(any('未確認' in e for e in errs(R)), 'U（区分未確認）を「推定」にできない')
R = good_rows(); R[5][2] = '確認済み'
ok(any('確度が公開の台帳と違います' in e for e in errs(R)), '公開の台帳が推定なのに内部だけ「確認済み」にした食い違いを見つける')
R = good_rows(); c = next(i for i, r in enumerate(R) if r[1].startswith('C'))
R[c][1] = 'A 説明'
ok(any('区分が公開の台帳' in e for e in errs(R)), '区分の食い違いを見つける')
R = good_rows(); R[c][3] = 'audit'
ok(any('公開状態' in e for e in errs(R)), '公開状態の食い違いを見つける')
R = good_rows(); a = next(i for i, r in enumerate(R) if r[4])
R[a][4] = None
ok(any('承認ID' in e for e in errs(R)), '承認ID の食い違いを見つける')
try:
    errs(good_rows(), head=['問題ID', '権利の区分（推定）', '公開状態', '承認ID'])
    ok(False, '必要な列が無い内部台帳は止める')
except SystemExit:
    ok(True, '')

print(f'internal_ledger: {passed} OK' + (f', {failed} NG' if failed else ''))
sys.exit(1 if failed else 0)
