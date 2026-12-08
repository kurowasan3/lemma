#!/usr/bin/env python3
"""tools/xlsx_technique_columns.py：旧「解法」列からの変換と、2列がある管理表の更新（差分だけ書く・止まるべき入力・書いたあとの確かめ）"""
import json
import sys
import tempfile
from pathlib import Path

import openpyxl

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / 'tools'))
import xlsx_technique_columns as X  # noqa: E402

passed = failed = 0


def ok(c, m):
    global passed, failed
    if c:
        passed += 1
    else:
        failed += 1
        print('  FAIL ' + m)


def fails(fn, m):
    try:
        fn()
    except SystemExit as e:
        ok(True, m)
        return str(e)
    ok(False, m + '（止まらなかった）')
    return ''


tmp = Path(tempfile.mkdtemp())
content = tmp / 'content'
(content / 'problems').mkdir(parents=True)
(content / 'techniques.json').write_text(json.dumps({'techniques': [
    {'id': 'discriminant', 'name': '判別式'}, {'id': 'square', 'name': '平方完成'}, {'id': 'vieta', 'name': '解と係数の関係'}]}, ensure_ascii=False))
(content / 'problems' / 'f.json').write_text(json.dumps([
    {'id': 'P1', 'technique_main': '判別式', 'technique_support': ['平方完成']},
    {'id': 'P2', 'technique_main': None, 'technique_support': []},
    {'id': 'P3'},
    {'id': 'P4', 'technique_main': '平方完成', 'technique_support': []},
], ensure_ascii=False))
specs = X.content_specs(content)


def book(name, head, rows, extra_sheet=True):
    wb = openpyxl.Workbook()
    ws = wb.active
    ws.title = '問題一覧'
    ws.append(head)
    for r in rows:
        ws.append(r)
    if extra_sheet:
        wb.create_sheet('説明').append(['ほかのシート'])
    p = tmp / name
    wb.save(p)
    return p


H = ['ID', 'メモ', '主な解法', '補助の解法']
# 更新：P1 は ID で書いてある（名前にそろえる）・P2 は空欄・P3 はそのまま・P4 は違う主
src = book('u.xlsx', H, [['P1', 'a', 'discriminant', '平方完成'], ['P2', 'b', None, None], ['P3', 'c', None, None], ['P4', 'd', '判別式', '補助の解法なし']])
r = X.convert(src, tmp / 'u_out.xlsx', content=content)
ok(r['mode'] == 'update', '2列がある管理表は更新として扱う')
ok({c[0] for c in r['changes']} == {'P1', 'P2', 'P4'}, f'content と違う問題だけを書き換える（{[c[0] for c in r["changes"]]}）')
ws = openpyxl.load_workbook(tmp / 'u_out.xlsx')['問題一覧']
ok([[c.value for c in row] for row in ws.iter_rows(min_row=2)] ==
   [['P1', 'a', '判別式', '平方完成'], ['P2', 'b', '主な解法なし', '補助の解法なし'], ['P3', 'c', None, None], ['P4', 'd', '平方完成', '補助の解法なし']],
   '書いた値（予約語・名前にそろえる・自動は空欄のまま・ほかの列は同じ）')
ok('説明' in openpyxl.load_workbook(tmp / 'u_out.xlsx').sheetnames, 'ほかのシートを残す')
ok(openpyxl.load_workbook(src)['問題一覧'].cell(2, 3).value == 'discriminant', '元のファイルは書き換えない')
r2 = X.convert(tmp / 'u_out.xlsx', tmp / 'u_out2.xlsx', content=content)
ok(r2['changes'] == [], '更新したものをもう一度更新しても変わらない')
fails(lambda: X.convert(src, tmp / 'u_out.xlsx', content=content), '出力先がすでにあれば止める')

# 止まるべき入力（何も書かない）
cases = {
    '問題IDの重複': [['P1', '', '判別式', '平方完成'], ['P1', '', '判別式', '平方完成'], ['P2', '', None, None], ['P4', '', None, None]],
    'content の指定が管理表に無い': [['P1', '', '判別式', '平方完成'], ['P2', '', None, None]],
    '片方だけ空欄': [['P1', '', '判別式', None], ['P2', '', None, None], ['P4', '', None, None]],
    '解法カードに無い名前': [['P1', '', '判別式', '平方完成 '], ['P2', '', None, None], ['P4', '', '平方完成X', '補助の解法なし']],
    '管理表にだけ指定がある': [['P1', '', None, None], ['P2', '', None, None], ['P3', '', '判別式', '補助の解法なし'], ['P4', '', None, None]],
}
for i, (why, rows) in enumerate(cases.items()):
    p = book(f'bad{i}.xlsx', H, rows)
    msg = fails(lambda p=p, i=i: X.convert(p, tmp / f'bad{i}_out.xlsx', content=content), f'止まる：{why}')
    ok(not (tmp / f'bad{i}_out.xlsx').exists(), f'止まったときは書かない：{why}')
ok('P3' in msg, '管理表にだけ指定がある問題の ID を示す')
# --allow：管理表にだけある指定を、content を正として消す
p = book('allow.xlsx', H, cases['管理表にだけ指定がある'])
r = X.convert(p, tmp / 'allow_out.xlsx', allow=['P3'], content=content)
ws = openpyxl.load_workbook(tmp / 'allow_out.xlsx')['問題一覧']
ok(ws.cell(4, 3).value is None and ws.cell(4, 4).value is None, '--allow の問題は content（自動）にそろえて空欄にする')
fails(lambda: X.convert(book('half.xlsx', ['ID', '主な解法'], [['P1', '判別式']]), tmp / 'half_out.xlsx', content=content), '片方の列しか無い管理表は止める')
fails(lambda: X.convert(book('both.xlsx', ['ID', '解法', '主な解法', '補助の解法'], [['P1', '判別式', '判別式', '平方完成']]),
                        tmp / 'both_out.xlsx', content=content), '旧列と新しい2列が両方ある管理表は止める')

# 旧「解法」列からの変換（今までの使い方）
p = book('legacy.xlsx', ['ID', '解法', 'メモ'], [['P1', '判別式、平方完成', 'a'], ['P2', '主な解法なし', 'b'], ['P3', None, 'c'], ['P4', '平方完成', 'd']])
r = X.convert(p, tmp / 'legacy_out.xlsx', content=content)
ws = openpyxl.load_workbook(tmp / 'legacy_out.xlsx')['問題一覧']
ok(r['mode'] == 'convert' and r['legacy_removed'], '旧列があれば変換する')
ok([c.value for c in ws[1]] == ['ID', 'メモ', '主な解法', '補助の解法'], '旧列を消し、2列を最後に足す')
ok([[c.value for c in row] for row in ws.iter_rows(min_row=2)] ==
   [['P1', 'a', '判別式', '平方完成'], ['P2', 'b', '主な解法なし', '補助の解法なし'], ['P3', 'c', None, None], ['P4', 'd', '平方完成', '補助の解法なし']],
   '変換した値と、ほかの列')
p = book('legacy_bad.xlsx', ['ID', '解法'], [['P1', '平方完成'], ['P2', '主な解法なし'], ['P3', None], ['P4', '平方完成']])
fails(lambda: X.convert(p, tmp / 'legacy_bad_out.xlsx', content=content), '旧列と content が合わなければ止める')

print(f'管理表の解法の列の変換と更新：{passed} 件合格' + (f'，{failed} 件失敗' if failed else ''))
sys.exit(1 if failed else 0)
