#!/usr/bin/env python3
"""非公開の内部台帳（xlsx。リポジトリの外に置く）と公開の台帳 content/rights.json を照合する（v0.70.16）。

内部台帳そのものはリポジトリに入れない。この道具は手元で内部台帳のパスを渡して使う：
  python3 tools/check_internal_ledger.py /path/to/Lemma_権利の内部台帳.xlsx

照合すること
  - 問題ID が一意で、空でない
  - 公開の台帳の既存問題（tools/rights_baseline.txt）と、公開の台帳に書いた新しい問題のすべてに行がある
  - 内部台帳にだけある不明な ID が無い
  - 出典の区分が空欄でない（分からないものは「U 区分未確認」と明示する）
  - 区分の確度が「推定」「確認済み」「未確認」のどれかで、U は「未確認」、公開の台帳の区分・確度と一致する
  - 公開状態・承認ID が公開の台帳と一致する（期限切れの承認は非公開として扱う）
"""
import json
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import check_rights as CR  # noqa: E402

SHEET = '権利の内部台帳'
COL_ID, COL_RISK, COL_CERT, COL_PUB, COL_APPR = '問題ID', '権利の区分（推定）', '区分の確度', '公開状態', '承認ID'
CERTS = ('推定', '確認済み', '未確認')


def read_rows(path):
    import openpyxl
    wb = openpyxl.load_workbook(path, read_only=True, data_only=True)
    if SHEET not in wb.sheetnames:
        raise SystemExit(f'シート「{SHEET}」がありません')
    rows = list(wb[SHEET].iter_rows(values_only=True))
    head = [str(x or '').strip() for x in rows[0]]
    for c in (COL_ID, COL_RISK, COL_CERT, COL_PUB, COL_APPR):
        if c not in head:
            raise SystemExit(f'列「{c}」がありません')
    out = []
    for i, r in enumerate(rows[1:], start=2):
        d = {h: (r[j] if j < len(r) else None) for j, h in enumerate(head)}
        if all(v in (None, '') for v in d.values()):
            continue
        d['_row'] = i
        out.append(d)
    return out


def check(rows, L, all_ids):
    """(誤り, 件数のまとめ)"""
    err = []
    seen = {}
    for d in rows:
        pid = str(d.get(COL_ID) or '').strip()
        if not pid:
            err.append(f'{d["_row"]}行目：問題ID が空です')
            continue
        if pid in seen:
            err.append(f'{pid}：ID が重複しています（{seen[pid]}行目と{d["_row"]}行目）')
            continue
        seen[pid] = d['_row']
        if pid not in all_ids:
            err.append(f'{pid}：内部台帳にだけある不明な ID です')
            continue
        risk = str(d.get(COL_RISK) or '').strip()
        code = risk[:1]
        if not risk or code not in CR.RISK_CODES:
            err.append(f'{pid}：出典の区分が空欄か不正です（分からないものは「U 区分未確認」と書く）')
        cert = str(d.get(COL_CERT) or '').strip()
        if cert not in CERTS:
            err.append(f'{pid}：区分の確度は {"・".join(CERTS)} のどれか（{cert or "空欄"}）')
        elif code == 'U' and cert != '未確認':
            err.append(f'{pid}：U（区分未確認）の確度は「未確認」')
        elif code != 'U' and cert == '未確認':
            err.append(f'{pid}：区分 {code} を書いたなら確度は「推定」か「確認済み」')
        pc, ps = L.risk(pid)
        if pc is not None and code in CR.RISK_CODES and code != pc:
            err.append(f'{pid}：区分が公開の台帳（{pc}）と違います（{code}）')
        if ps == 'confirmed' and cert != '確認済み' or cert == '確認済み' and ps != 'confirmed':
            err.append(f'{pid}：確度が公開の台帳と違います（内部 {cert}・公開 {ps}）')
        e = L.effective(pid) or {}
        want = e.get('publish') if L.served(pid) or e.get('publish') != 'audit' else 'hidden'
        got = str(d.get(COL_PUB) or '').strip()
        if got != want:
            err.append(f'{pid}：公開状態が公開の台帳と違います（内部 {got or "空欄"}・公開 {want}）')
        ga = str(d.get(COL_APPR) or '').strip()
        wa = e.get('approval') or ''
        if ga != wa:
            err.append(f'{pid}：承認ID が公開の台帳と違います（内部 {ga or "空欄"}・公開 {wa or "なし"}）')
    for pid in sorted(all_ids - set(seen)):
        err.append(f'{pid}：内部台帳に行がありません')
    return err, {'rows': len(rows), 'ids': len(seen), 'public': len(all_ids)}


def ledger_ids(L, problems=None):
    ids = set(L.base) | set(L.led.get('problems', {}))
    return ids


def main():
    if len(sys.argv) < 2:
        raise SystemExit(__doc__)
    L = CR.load_ledger()
    rows = read_rows(sys.argv[1])
    err, n = check(rows, L, ledger_ids(L))
    if err:
        print(f'内部台帳と公開の台帳に {len(err)}件の食い違いがあります：')
        for e in err[:60]:
            print('  ' + e)
        sys.exit(1)
    print(f'内部台帳 {n["rows"]}行・公開の台帳 {n["public"]}問：ID は完全に一致し、区分・確度・公開状態・承認ID も一致します')


if __name__ == '__main__':
    main()
