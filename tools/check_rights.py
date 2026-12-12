#!/usr/bin/env python3
"""問題の権利状態と公開状態の台帳（content/rights.json）を点検する（v0.70.16）。

権利状態（rights）と公開状態（publish）は別の項目として管理する。数学的に正しいことは公開できることを意味せず、
権利上公開できることは数学的に正しいことを意味しない（人による数学的確認は quality.checks.human。docs/rights.md）。

権利状態 rights
  original       独自作成（権利が Lemma にあることを確認した）
  licensed       許諾取得済み（scope に媒体・商用・改変・期間を記録）
  public_domain  パブリックドメイン等（根拠を basis に記録）
  pending        権利確認待ち（出典・権利の調査が終わっていない）
  restricted     公開・利用に制限がある（一般には配信しない）
  prohibited     利用不可（配信しない）

公開状態 publish
  public   一般に配信する。rights が original・licensed（web が true）・public_domain のときだけ
  audit    権利の監査中の既存問題を、監査が終わるまで暫定的に配信する。v0.70.16 の時点で収録していた問題
           （tools/rights_baseline.txt）だけに使える。新しい問題には使えない
  hidden   配信しない（データは残す。学習記録も消さない）

公開リポジトリには、契約書・交渉の内容・出典の書名などの内部情報を置かない。それらは非公開の内部台帳で管理し、
ここには状態と、公開してよい短い根拠（basis）・出典表示（credit）だけを書く。

使い方
  python3 tools/check_rights.py            点検（CI）
  python3 tools/check_rights.py --summary  権利状態・公開状態ごとの問題数
"""
import hashlib
import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
LEDGER = ROOT / 'content' / 'rights.json'
BASELINE = ROOT / 'tools' / 'rights_baseline.txt'
# 基準の一覧（v0.70.16 の時点で収録していた 5,532 問）の値。一覧を書きかえて新しい問題を「既存」にすることを防ぐ
BASELINE_COUNT = 5532
BASELINE_SHA256 = '5cd6fd1fcad83549b1a533354dd0a5c6b351069bcc9ad0193989003afe6cc548'
RIGHTS = ('original', 'licensed', 'public_domain', 'pending', 'restricted', 'prohibited')
PUBLISH = ('public', 'audit', 'hidden')
CLEARED = ('original', 'licensed', 'public_domain')
SCOPE_KEYS = ('web', 'ios', 'offline', 'commercial', 'modify', 'redistribute')


def load_problems(root=ROOT):
    out = {}
    for f in sorted((root / 'content' / 'problems').glob('*.json')):
        for p in json.loads(f.read_text(encoding='utf-8')):
            out[p['id']] = p
    return out


def baseline_ids(path=BASELINE):
    return [x for x in path.read_text(encoding='utf-8').split('\n') if x]


def baseline_sha(ids):
    return hashlib.sha256('\n'.join(ids).encode('utf-8')).hexdigest()


def effective(led, pid, base):
    """問題の実際の状態（台帳の個別の値。無ければ既存問題の既定値）"""
    e = led.get('problems', {}).get(pid)
    if e is not None:
        return {**(led['default'] if pid in base else {}), **e}
    return dict(led['default']) if pid in base else None


def check(problems, led, base_list, baseline_sha_expected=BASELINE_SHA256, baseline_count=BASELINE_COUNT):
    err = []
    if led.get('schema') != 'lemma.rights/1':
        err.append('schema が lemma.rights/1 ではありません')
    if len(base_list) != baseline_count or baseline_sha(base_list) != baseline_sha_expected:
        err.append(f'基準の一覧 tools/rights_baseline.txt が変わっています（{len(base_list)}件）。既存問題の一覧は書きかえられません')
    base = set(base_list)
    d = led.get('default', {})
    if d.get('rights') != 'pending' or d.get('publish') not in ('audit', 'hidden'):
        err.append('既存問題の既定値は rights: pending、publish: audit か hidden でなければなりません')
    for pid in led.get('problems', {}):
        if pid not in problems:
            err.append(f'{pid}: 台帳にあるのに問題データに無い（ID は消さず非公開に）')
    for pid in problems:
        e = effective(led, pid, base)
        if e is None:
            err.append(f'{pid}: 新しい問題の権利状態・公開状態がありません（content/rights.json の problems に書く）')
            continue
        r, p = e.get('rights'), e.get('publish')
        if r not in RIGHTS:
            err.append(f'{pid}: rights {r!r} は {"・".join(RIGHTS)} のどれか')
        if p not in PUBLISH:
            err.append(f'{pid}: publish {p!r} は {"・".join(PUBLISH)} のどれか')
        if p == 'audit' and pid not in base:
            err.append(f'{pid}: 監査中の暫定配信（audit）は既存問題だけ。新しい問題は権利を確認してから public にする')
        if p == 'public' and r not in CLEARED:
            err.append(f'{pid}: 権利が確認されていない（{r}）のに public です')
        if p == 'hidden' and problems[pid].get('kind') == 'interactive':
            err.append(f'{pid}: 内蔵の操作問題（js/content.js）はまだ非公開にできません（アプリ側が未対応）')
        if r in ('restricted', 'prohibited') and p != 'hidden':
            err.append(f'{pid}: {r} の問題は hidden にする')
        if r == 'licensed':
            sc = e.get('scope')
            if not isinstance(sc, dict) or any(not isinstance(sc.get(k), bool) for k in SCOPE_KEYS) or not sc.get('checked'):
                err.append(f'{pid}: licensed には scope（{"・".join(SCOPE_KEYS)} の真偽と、確認日 checked）が要る')
            elif p == 'public' and not sc.get('web'):
                err.append(f'{pid}: 許諾の範囲に Web が無いのに public です')
        if r in ('public_domain', 'original') and p == 'public' and not e.get('basis'):
            err.append(f'{pid}: {r} を public にするには根拠 basis（短い説明）が要る')
    return err


def summary(problems, led, base):
    from collections import Counter
    c = Counter()
    for pid in problems:
        e = effective(led, pid, base) or {}
        c[(e.get('rights'), e.get('publish'))] += 1
    return c


def main():
    problems = load_problems()
    led = json.loads(LEDGER.read_text(encoding='utf-8'))
    base_list = baseline_ids()
    if '--summary' in sys.argv:
        for (r, p), n in sorted(summary(problems, led, set(base_list)).items(), key=lambda x: (str(x[0][0]), str(x[0][1]))):
            print(f'{r:14} {p:7} {n}')
        return
    err = check(problems, led, base_list)
    if err:
        print(f'権利・公開の台帳に {len(err)}件の誤りがあります：')
        for e in err[:40]:
            print('  ' + e)
        sys.exit(1)
    c = summary(problems, led, set(base_list))
    pub = sum(n for (r, p), n in c.items() if p != 'hidden')
    print(f'権利・公開の台帳：{len(problems)}問（配信 {pub}問・うち権利確認済み {sum(n for (r, p), n in c.items() if p == "public")}問、非公開 {len(problems) - pub}問）')


if __name__ == '__main__':
    main()
