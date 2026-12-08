#!/usr/bin/env python3
"""管理表の解法の列を、content の指定（technique_main・technique_support）から新しい2列で書いた「別のファイル」を作る。

使い方：
    python3 tools/xlsx_technique_columns.py 元の管理表.xlsx 新しい管理表.xlsx [--allow ID,ID,…]

すること：
  1. 元のファイルは読むだけ（上書きしない。出力先が元と同じか、すでにあれば止める）。
  2. 「問題一覧」シートの旧「解法」列（v0.28.x の1列）があれば、その値と content の指定を照合する。
     旧列の値は「先頭が主、残りが補助」、「主な解法なし」は主なし（補助はタグから来ていたので照合しない）。
     合わない行があれば止める（--allow に書いた問題だけは、content の方が新しいものとして許す）。
  3. 旧「解法」列を消し、最後に「主な解法」「補助の解法」の2列を足して、content の指定を書く。
       明示の指定がある問題：主な解法＝名前か「主な解法なし」、補助の解法＝名前を読点区切りか「補助の解法なし」
       自動の問題：2列とも空欄
  4. content の明示の指定のうち、管理表に行が無いものがあれば止める（黙って落とさない）。
ほかのセル・シートは変えない（書いたあとで全セルを読み直して確かめる）。

すでに「主な解法」「補助の解法」の2列がある管理表（v0.29.0〜）は、更新として扱う（v0.70.2〜）：
  1. 2列の今の値を、取り込み（tools/xlsx_to_content.py の parse_techniques）と同じ読み方で読む。
  2. 次のどれかがあれば止める（何も書かない）：
       問題IDの重複・content の明示の指定のうち管理表に行が無い問題・2列の書き方の誤り（片方だけ空欄など）・
       解法カードに無い名前・管理表にだけ指定がある問題（content は自動。--allow に書いた問題だけは content を正として消す）
  3. content と違うセルだけを書き換え、「問題ID：前 → 後」を一覧に出す。名前の代わりに ID が書いてあるセルも、content の書き方にそろえる。
  4. 書いたファイルを読み直し、2列が content の指定とすべて一致すること、ほかのセルが元と同じことを確かめる。
"""
import copy
import json
import re
import sys
from pathlib import Path

import openpyxl

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(Path(__file__).resolve().parent))
from build_app_data import NO_MAIN, NO_SUPPORT  # noqa: E402
from xlsx_to_content import parse_techniques  # noqa: E402

SHEET = '問題一覧'


def content_specs(content=ROOT / 'content'):
    out = {}
    for f in sorted((Path(content) / 'problems').glob('*.json')):
        for p in json.loads(f.read_text(encoding='utf-8')):
            if 'technique_main' in p or 'technique_support' in p:
                out[p['id']] = (p.get('technique_main'), p.get('technique_support') or [])
    return out


def cells(main, sup):
    return (NO_MAIN if main is None else main), ('、'.join(sup) if sup else NO_SUPPORT)


def legacy_of(main, sup):
    """旧「解法」列で同じ意味になる値（主なしの補助は旧形式ではタグ由来なので書かない）"""
    return [NO_MAIN] if main is None else [main, *sup]


def split(raw):
    return [t.strip() for t in re.split(r'[,、，]', str(raw or '')) if t.strip()]


def convert(src, dst, allow=(), content=ROOT / 'content'):
    src, dst = Path(src), Path(dst)
    if dst.exists() or dst.resolve() == src.resolve():
        raise SystemExit(f'出力先 {dst} がすでにあるか、元のファイルと同じです（上書きしません）')
    specs = content_specs(content)
    wb = openpyxl.load_workbook(src)
    ws = wb[SHEET]
    head = [str(c.value or '').strip() for c in ws[1]]
    while head and not head[-1]:
        head.pop()
    if '主な解法' in head or '補助の解法' in head:
        return update(src, dst, wb, ws, head, specs, allow, content)
    legacy = head.index('解法') + 1 if '解法' in head else None
    idcol = head.index('ID') + 1
    rows, problems = {}, []
    for r in range(2, ws.max_row + 1):
        pid = ws.cell(r, idcol).value
        if not pid:
            continue
        pid = str(pid).strip()
        rows[pid] = r
        if legacy:
            old = split(ws.cell(r, legacy).value)
            new = legacy_of(*specs[pid]) if pid in specs else []
            if old != new and pid not in allow:
                problems.append(f'{pid}（{r}行目）：旧「解法」列 {old or "空欄"} ／ content {new or "未指定（自動）"}')
    missing = sorted(set(specs) - set(rows))
    if missing:
        problems.append(f'content の明示の指定のうち、管理表に行が無い問題：{missing}')
    if problems:
        raise SystemExit('照合で合わない行があります（何も書いていません）：\n  ' + '\n  '.join(problems))
    style = ws.cell(1, len(head))
    if legacy:
        ws.delete_cols(legacy)
        head.pop(legacy - 1)
    c_main, c_sup = len(head) + 1, len(head) + 2
    for c, title in ((c_main, '主な解法'), (c_sup, '補助の解法')):
        h = ws.cell(1, c, title)
        h.font, h.fill, h.alignment, h.border = (copy.copy(x) for x in (style.font, style.fill, style.alignment, style.border))
        ws.column_dimensions[openpyxl.utils.get_column_letter(c)].width = 36
    for pid, (main, sup) in specs.items():
        m, s = cells(main, sup)
        ws.cell(rows[pid], c_main, m)
        ws.cell(rows[pid], c_sup, s)
    wb.save(dst)
    verify(src, dst, specs, (c_main, c_sup), deleted=legacy)
    return {'mode': 'convert', 'rows': len(rows), 'written': len(specs), 'legacy_removed': bool(legacy), 'columns': (c_main, c_sup)}


def card_names(content=ROOT / 'content'):
    d = json.loads((Path(content) / 'techniques.json').read_text(encoding='utf-8'))
    return {x for t in d['techniques'] for x in [t['id'], t['name'], *t.get('former', [])]}


def show(v):
    return '空欄（自動）' if v is None else f'主={NO_MAIN if v[0] is None else v[0]}／補助={"、".join(v[1]) or NO_SUPPORT}'


def read_specs(ws, idcol, c_main, c_sup):
    """2列を取り込みと同じ読み方で読む。戻り値：({ID: 行}, {ID: (主, [補助]) か None}, 誤り)"""
    rows, got, errs = {}, {}, []
    for r in range(2, ws.max_row + 1):
        pid = ws.cell(r, idcol).value
        if not pid:
            continue
        pid = str(pid).strip()
        if pid in rows:
            errs.append(f'問題ID {pid} が {rows[pid]}行目と {r}行目にある')
            continue
        rows[pid] = r
        rec = {'_cols': {'technique_main', 'technique_support'},
               'technique_main': ws.cell(r, c_main).value, 'technique_support': ws.cell(r, c_sup).value}
        spec, e = parse_techniques(rec)
        errs += [f'{pid}（{r}行目）：{x}' for x in e]
        got[pid] = (spec['technique_main'], spec['technique_support']) if spec else None
    return rows, got, errs


def update(src, dst, wb, ws, head, specs, allow, content):
    if '主な解法' not in head or '補助の解法' not in head:
        raise SystemExit('「主な解法」「補助の解法」の列は2つそろえて置く（片方だけの管理表は直してから使う）')
    if '解法' in head:
        raise SystemExit('旧「解法」列と新しい2列が両方ある（どちらが正しいか決めてから使う）')
    idcol, c_main, c_sup = head.index('ID') + 1, head.index('主な解法') + 1, head.index('補助の解法') + 1
    rows, got, problems = read_specs(ws, idcol, c_main, c_sup)
    names = card_names(content)
    for pid, v in got.items():
        if v:
            for x in ([v[0]] if v[0] is not None else []) + list(v[1]):
                if x not in names:
                    problems.append(f'{pid}（{rows[pid]}行目）：解法カードに無い名前「{x}」')
    missing = sorted(set(specs) - set(rows))
    if missing:
        problems.append(f'content の明示の指定のうち、管理表に行が無い問題：{missing}')
    only_sheet = sorted(pid for pid, v in got.items() if v and pid not in specs and pid not in allow)
    if only_sheet:
        problems.append(f'管理表にだけ指定がある問題（content は自動。content を正とするなら --allow に書く）：{only_sheet}')
    if problems:
        raise SystemExit('更新を中止しました（何も書いていません）：\n  ' + '\n  '.join(problems))
    changes = []
    for pid, r in rows.items():
        want = specs.get(pid)
        have = got[pid]
        if want != have:
            changes.append((pid, have, want))
            m, sp = cells(*want) if want else (None, None)
            ws.cell(r, c_main).value = m   # ws.cell(r, c, None) は値を消さないので .value に入れる
            ws.cell(r, c_sup).value = sp
    wb.save(dst)
    verify(src, dst, specs, (c_main, c_sup))
    return {'mode': 'update', 'rows': len(rows), 'written': len(specs), 'changes': changes, 'columns': (c_main, c_sup)}


def verify(src, dst, specs, cols, deleted=None):
    """書いたファイルを読み直す：2列が content の指定と一致し、ほかのセルが元と同じ（旧列を消したときは列をずらして比べる）"""
    a, b = openpyxl.load_workbook(src)[SHEET], openpyxl.load_workbook(dst)[SHEET]
    head = [str(c.value or '').strip() for c in b[1]]
    rows, got, errs = read_specs(b, head.index('ID') + 1, *cols)
    bad = errs + [f'{pid}：{show(got.get(pid))} ／ content {show(specs.get(pid))}'
                  for pid in rows if got.get(pid) != specs.get(pid)]
    for r in range(1, max(a.max_row, b.max_row) + 1):
        for c in range(1, a.max_column + 1):
            if c == deleted:
                continue
            cb = c - 1 if deleted and c > deleted else c
            if cb in cols:
                continue
            if a.cell(r, c).value != b.cell(r, cb).value:
                bad.append(f'{r}行{c}列が元と違う')
                break
    for name in openpyxl.load_workbook(src).sheetnames:
        if name != SHEET and name not in openpyxl.load_workbook(dst).sheetnames:
            bad.append(f'シート「{name}」が無くなった')
    if bad:
        Path(dst).unlink()
        raise SystemExit('書いたファイルの確かめで合わないところがありました（出力を消しました）：\n  ' + '\n  '.join(bad[:30]))


def main():
    args = [a for a in sys.argv[1:] if not a.startswith('--')]
    allow = []
    if '--allow' in sys.argv:
        allow = [x for x in sys.argv[sys.argv.index('--allow') + 1].split(',') if x]
        args = [a for a in args if a != sys.argv[sys.argv.index('--allow') + 1]]
    if len(args) != 2:
        raise SystemExit(__doc__)
    r = convert(args[0], args[1], allow)
    if r['mode'] == 'update':
        print(f'書き換えるセルのある問題：{len(r["changes"])}問')
        for pid, have, want in r['changes']:
            print(f'  {pid}：{show(have)} → {show(want)}')
        print(f'{args[1]} を書きました（更新）：問題 {r["rows"]}行・明示の指定 {r["written"]}問。2列が content と一致し、ほかのセルが元と同じことを確かめました')
        return
    print(f'{args[1]} を書きました：問題 {r["rows"]}行・明示の指定 {r["written"]}問・旧「解法」列 {"削除" if r["legacy_removed"] else "なし"}')


if __name__ == '__main__':
    main()
