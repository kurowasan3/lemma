#!/usr/bin/env python3
"""問題の権利状態と公開状態の台帳（content/rights.json）を点検する（v0.70.16・lemma.rights/2）。

権利状態（rights）と公開状態（publish）は別の項目として管理する。数学的に正しいことは公開できることを意味せず、
権利上公開できることは数学的に正しいことを意味しない（人による数学的確認は quality.checks.human。docs/rights.md）。

権利状態 rights
  original       独自作成（確認の記録 confirmed が要る）
  licensed       許諾取得済み（scope に媒体・商用・改変・再配布・期間 until・確認日 checked、確認の記録 confirmed）
  public_domain  パブリックドメイン等（根拠 basis と確認の記録 confirmed）
  pending        権利確認待ち（出典・権利の調査が終わっていない）
  restricted     公開・利用に制限がある（配信しない）
  prohibited     利用不可（配信しない）

公開状態 publish
  public   一般に配信する。rights が original・licensed（Web の許諾あり・期間内）・public_domain のときだけ
  audit    権利の監査中の既存問題を、運営者の承認の期限まで暫定的に配信する。承認の記録（approvals）に入っている
           問題だけ。問題ごとの値に publish: audit と直接書くことはできない。
           既存の 5,532 問（tools/rights_baseline.txt）だけが対象で、新しい問題には使えない。
           出典の推定区分 C（市販の問題集）・G（書名の記録なし）・H（参考元の記録なし）は承認できない。
           D（出版社・著者のオリジナル問題とみられる）は、作り直した（content/revisions.json に本質的な改題がある）ものだけ。
           期限を過ぎた承認は点検で失敗し、データの作成では配信しない（hidden と同じ）
  hidden   配信しない（データ・ID は残す。学習記録・ブックマークも消さない）

既存問題の既定値は rights: pending・publish: hidden。運営者が承認したものだけが暫定配信になる。

出典の推定区分（risk）：管理表の参考元の記録から機械的に分けたもの（status: estimated。法的な判断ではない）。
問題ごとに確かめた区分は problems の risk（{code, status: confirmed, checked}）で上書きする。

公開リポジトリには、契約書・交渉の内容・出典の書名・権利者などの内部情報を置かない。それらは非公開の内部台帳
（tools/check_internal_ledger.py で照合）で管理し、ここには状態と、公開してよい短い根拠・出典表示だけを書く。

使い方
  python3 tools/check_rights.py            点検（CI。今日の日付は日本時間。LEMMA_TODAY=YYYY-MM-DD で変えられる）
  python3 tools/check_rights.py --summary  区分・公開状態・承認ごとの問題数と期限
"""
import hashlib
import json
import os
import re
import sys
from collections import Counter
from datetime import date, datetime, timedelta, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
LEDGER = ROOT / 'content' / 'rights.json'
BASELINE = ROOT / 'tools' / 'rights_baseline.txt'
REVISIONS = ROOT / 'content' / 'revisions.json'
# 基準の一覧（v0.70.16 の時点で収録していた 5,532 問）の値。一覧を書きかえて新しい問題を「既存」にすることを防ぐ
BASELINE_COUNT = 5532
BASELINE_SHA256 = '5cd6fd1fcad83549b1a533354dd0a5c6b351069bcc9ad0193989003afe6cc548'
SCHEMA = 'lemma.rights/2'
RIGHTS = ('original', 'licensed', 'public_domain', 'pending', 'restricted', 'prohibited')
PUBLISH = ('public', 'audit', 'hidden')
CLEARED = ('original', 'licensed', 'public_domain')
SCOPE_KEYS = ('web', 'ios', 'offline', 'commercial', 'modify', 'redistribute')
RISK_CODES = ('A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'U')
NO_AUDIT = ('C', 'G', 'H')          # 権利上の根拠が確認できるまで暫定配信を承認できない区分
NEEDS_REWRITE = ('D',)              # 作り直したものだけ暫定配信を承認できる区分
MAX_APPROVAL_DAYS = 366             # 暫定配信の承認は 1 年まで（それより長くは更新して判断し直す）
REVIEW_WARN_DAYS = 30               # 期限の 30 日前から警告する
APPROVAL_KEYS = ('kind', 'risk', 'approver', 'approved', 'review', 'expires', 'reason', 'checked', 'ids')
DATE_RE = re.compile(r'^\d{4}-\d{2}-\d{2}$')


def today_jst():
    s = os.environ.get('LEMMA_TODAY')
    if s:
        return date.fromisoformat(s)
    return datetime.now(timezone(timedelta(hours=9))).date()


def as_date(s):
    if not isinstance(s, str) or not DATE_RE.match(s):
        return None
    try:
        return date.fromisoformat(s)
    except ValueError:
        return None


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


def rewritten_ids(path=REVISIONS):
    """本質的な改題（作り直し）を記録した問題"""
    if not Path(path).exists():
        return set()
    led = json.loads(Path(path).read_text(encoding='utf-8'))
    return {pid for pid, r in led.get('problems', {}).items() if any(h.get('level') == 'major' for h in r.get('history', []))}


class Ledger:
    """台帳を読み、問題ごとの実際の状態を返す（build_app_data・audit_data・テストもこれを使う）"""

    def __init__(self, led, base, today=None):
        self.led = led
        self.base = set(base)
        self.today = today or today_jst()
        self.risk_of = {}
        for code, ids in (led.get('risk', {}).get('ids') or {}).items():
            for pid in ids:
                self.risk_of.setdefault(pid, code)
        self.approval_of = {}
        for aid, a in (led.get('approvals') or {}).items():
            for pid in a.get('ids', []):
                self.approval_of.setdefault(pid, aid)

    def risk(self, pid):
        """(区分, 推定か確認済みか)"""
        r = self.led.get('problems', {}).get(pid, {}).get('risk')
        if isinstance(r, dict) and r.get('code'):
            return r['code'], r.get('status', 'confirmed')
        code = self.risk_of.get(pid)
        return (code, self.led.get('risk', {}).get('status', 'estimated')) if code else (None, None)

    def effective(self, pid):
        """台帳の状態（承認を含む）。無ければ None（新しい問題で記録が無い）"""
        e = self.led.get('problems', {}).get(pid)
        if pid in self.base:
            out = {**self.led.get('default', {}), **(e or {})}
        elif e is not None:
            out = dict(e)
        else:
            return None
        aid = self.approval_of.get(pid)
        if aid and 'publish' not in (e or {}):
            out['publish'] = 'audit'
            out['approval'] = aid
        return out

    def approval_expired(self, aid):
        a = (self.led.get('approvals') or {}).get(aid) or {}
        exp = as_date(a.get('expires'))
        return exp is None or self.today > exp

    def served(self, pid):
        """データに出して配信するか（期限切れの承認・期間切れの許諾は配信しない）"""
        e = self.effective(pid)
        if not e:
            return False
        p = e.get('publish')
        if p == 'audit':
            return bool(e.get('approval')) and not self.approval_expired(e['approval'])
        if p == 'public':
            if e.get('rights') == 'licensed':
                until = (e.get('scope') or {}).get('until')
                if until is not None and (as_date(until) is None or self.today > as_date(until)):
                    return False
            return e.get('rights') in CLEARED
        return False


def load_ledger(root=ROOT, today=None):
    led = json.loads((root / 'content' / 'rights.json').read_text(encoding='utf-8'))
    return Ledger(led, baseline_ids(root / 'tools' / 'rights_baseline.txt'), today)


def check(problems, led, base_list, today=None, rewritten=None,
          baseline_sha_expected=BASELINE_SHA256, baseline_count=BASELINE_COUNT):
    """(誤り, 警告)"""
    err, warn = [], []
    today = today or today_jst()
    rewritten = rewritten if rewritten is not None else rewritten_ids()
    L = Ledger(led, base_list, today)
    if led.get('schema') != SCHEMA:
        err.append(f'schema が {SCHEMA} ではありません')
    if len(base_list) != baseline_count or baseline_sha(base_list) != baseline_sha_expected:
        err.append(f'基準の一覧 tools/rights_baseline.txt が変わっています（{len(base_list)}件）。既存問題の一覧は書きかえられません')
    base = set(base_list)
    for pid in base_list:
        if pid not in problems:
            err.append(f'{pid}: 既存の問題が問題データから消えています（ID・本文は消さず、非公開にする）')
    d = led.get('default', {})
    if d != {'rights': 'pending', 'publish': 'hidden'}:
        err.append('既存問題の既定値は rights: pending・publish: hidden（暫定配信は承認の記録を通してだけ）')
    for pid in led.get('problems', {}):
        if pid not in problems:
            err.append(f'{pid}: 台帳にあるのに問題データに無い（ID は消さず非公開に）')

    # 出典の推定区分
    rk = led.get('risk') or {}
    if rk.get('status') not in ('estimated', 'confirmed') or not rk.get('basis'):
        err.append('risk には status（estimated か confirmed）と basis（区分の出どころ）が要る')
    seen = Counter()
    for code, ids in (rk.get('ids') or {}).items():
        if code not in RISK_CODES:
            err.append(f'risk の区分 {code!r} は {"・".join(RISK_CODES)} のどれか')
        for pid in ids:
            seen[pid] += 1
            if pid not in base:
                err.append(f'{pid}: 既存問題でないのに出典の推定区分 {code} がある')
    for pid in base_list:
        if seen[pid] == 0:
            err.append(f'{pid}: 出典の区分がありません（不明なら U 区分未確認として明示する）')
        elif seen[pid] > 1:
            err.append(f'{pid}: 出典の区分が {seen[pid]} 個あります')
    for code in RISK_CODES:
        if code not in (rk.get('labels') or {}):
            err.append(f'risk.labels に区分 {code} の説明がありません')

    # 暫定配信の承認
    in_appr = Counter()
    for aid, a in (led.get('approvals') or {}).items():
        miss = [k for k in APPROVAL_KEYS if not a.get(k)]
        if miss:
            err.append(f'承認 {aid}: {"・".join(miss)} がありません（承認日・見直し日・期限・理由・リスク区分・判断者・確認結果・対象）')
            continue
        if a['kind'] != 'audit':
            err.append(f'承認 {aid}: kind は audit')
        ap, rv, ex = as_date(a['approved']), as_date(a['review']), as_date(a['expires'])
        if not (ap and rv and ex):
            err.append(f'承認 {aid}: 日付は YYYY-MM-DD')
        else:
            if not (ap <= rv <= ex):
                err.append(f'承認 {aid}: 承認日 ≤ 見直し日 ≤ 期限 になっていません')
            if (ex - ap).days > MAX_APPROVAL_DAYS:
                err.append(f'承認 {aid}: 期限が承認日から {MAX_APPROVAL_DAYS} 日を超えています（更新して判断し直す）')
            if ap > today:
                err.append(f'承認 {aid}: 承認日 {a["approved"]} が未来です')
            if today > ex:
                err.append(f'承認 {aid}: 暫定配信の期限 {a["expires"]} を過ぎています（{len(a["ids"])}問。'
                           f'配信を続けるなら運営者が判断し直して期限を更新、続けないなら承認を外す。期限切れの問題は配信しない）')
            elif (ex - today).days <= REVIEW_WARN_DAYS:
                warn.append(f'承認 {aid}: 暫定配信の期限 {a["expires"]} まで {(ex - today).days} 日')
            if today >= rv and today <= ex:
                warn.append(f'承認 {aid}: 見直し日 {a["review"]} を過ぎています')
        if a['risk'] in NO_AUDIT:
            err.append(f'承認 {aid}: 区分 {a["risk"]}（{(rk.get("labels") or {}).get(a["risk"], "")}）は権利上の根拠が確認できるまで暫定配信を承認できません')
        for pid in a['ids']:
            in_appr[pid] += 1
            if pid not in problems:
                err.append(f'承認 {aid}: {pid} は問題データに無い')
                continue
            if pid not in base:
                err.append(f'{pid}: 監査中の暫定配信（audit）は既存問題だけ。新しい問題は権利を確認してから public にする')
            code, _ = L.risk(pid)
            if code != a['risk']:
                err.append(f'承認 {aid}: {pid} の区分は {code}（承認の区分 {a["risk"]} と違う。区分ごとに承認する）')
            if code in NO_AUDIT:
                err.append(f'{pid}: 区分 {code} の問題は暫定配信にできません')
            if code in NEEDS_REWRITE and pid not in rewritten:
                err.append(f'{pid}: 区分 {code} は作り直した問題（content/revisions.json に本質的な改題）だけ暫定配信にできます')
            e = led.get('problems', {}).get(pid, {})
            if 'publish' in e:
                err.append(f'{pid}: 承認の対象なのに問題ごとの publish（{e["publish"]}）もある。どちらか一方にする')
            if {**d, **e}.get('rights') != 'pending':
                err.append(f'{pid}: 暫定配信は権利確認待ち（pending）の問題だけ')
    for pid, n in in_appr.items():
        if n > 1:
            err.append(f'{pid}: {n} 件の承認に入っています')

    for pid in problems:
        e = L.effective(pid)
        if e is None:
            err.append(f'{pid}: 新しい問題の権利状態・公開状態がありません（content/rights.json の problems に書く）')
            continue
        raw = led.get('problems', {}).get(pid, {})
        r, p = e.get('rights'), e.get('publish')
        code, _ = L.risk(pid)
        if r not in RIGHTS:
            err.append(f'{pid}: rights {r!r} は {"・".join(RIGHTS)} のどれか')
        if p not in PUBLISH:
            err.append(f'{pid}: publish {p!r} は {"・".join(PUBLISH)} のどれか')
        if raw.get('publish') == 'audit':
            err.append(f'{pid}: publish: audit は問題ごとに書けない（運営者の承認 approvals に入れる）')
        if p == 'public' and r not in CLEARED:
            err.append(f'{pid}: 権利が確認されていない（{r}）のに public です')
        if p == 'hidden' and problems[pid].get('kind') == 'interactive':
            err.append(f'{pid}: 内蔵の操作問題（js/content.js）はまだ非公開にできません（アプリ側が未対応）')
        if r in ('restricted', 'prohibited') and p != 'hidden':
            err.append(f'{pid}: {r} の問題は hidden にする')
        if r in CLEARED:
            cf = e.get('confirmed')
            if not isinstance(cf, dict) or not cf.get('by') or not as_date(cf.get('date')):
                err.append(f'{pid}: {r} にするには確認の記録 confirmed（判断者 by・確認日 date）が要る（推測で確定しない）')
            elif as_date(cf['date']) > today:
                err.append(f'{pid}: 確認日 {cf["date"]} が未来です')
        if r in ('public_domain', 'original') and not e.get('basis'):
            err.append(f'{pid}: {r} には根拠 basis（短い説明）が要る')
        if r == 'original' and code not in (None, 'U') and pid not in rewritten:
            err.append(f'{pid}: 出典の記録がある問題（区分 {code}）は、作り直して（content/revisions.json）確認しない限り original にできない')
        if r == 'licensed':
            sc = e.get('scope')
            if (not isinstance(sc, dict) or any(not isinstance(sc.get(k), bool) for k in SCOPE_KEYS)
                    or not as_date(sc.get('checked')) or 'until' not in sc
                    or (sc['until'] is not None and not as_date(sc['until']))):
                err.append(f'{pid}: licensed には scope（{"・".join(SCOPE_KEYS)} の真偽、確認日 checked、期間 until（無期限なら null））が要る')
            elif p == 'public' and not sc.get('web'):
                err.append(f'{pid}: 許諾の範囲に Web が無いのに public です')
            elif p == 'public' and sc['until'] is not None and today > as_date(sc['until']):
                err.append(f'{pid}: 許諾の期間 {sc["until"]} を過ぎているのに public です')
    return err, warn


def summary(problems, L):
    c = Counter()
    for pid in problems:
        e = L.effective(pid) or {}
        code, _ = L.risk(pid)
        c[(code or '-', e.get('rights'), e.get('publish'), L.served(pid))] += 1
    return c


def main():
    problems = load_problems()
    led = json.loads(LEDGER.read_text(encoding='utf-8'))
    base_list = baseline_ids()
    L = Ledger(led, base_list)
    if '--summary' in sys.argv:
        print(f'今日（日本時間）：{L.today}')
        for (code, r, p, s), n in sorted(summary(problems, L).items(), key=lambda x: tuple(map(str, x[0]))):
            print(f'区分 {code:2} {r:14} {p:7} {"配信" if s else "非公開"} {n}')
        for aid, a in (led.get('approvals') or {}).items():
            print(f'承認 {aid}: 区分 {a.get("risk")}・{len(a.get("ids", []))}問・判断者 {a.get("approver")}・承認 {a.get("approved")}・見直し {a.get("review")}・期限 {a.get("expires")}')
        return
    err, warn = check(problems, led, base_list, L.today)
    for w in warn:
        print('  警告 ' + w)
    if err:
        print(f'権利・公開の台帳に {len(err)}件の誤りがあります（今日 {L.today}）：')
        for e in err[:40]:
            print('  ' + e)
        sys.exit(1)
    served = [pid for pid in problems if L.served(pid)]
    audit = sum(1 for pid in served if L.effective(pid).get('publish') == 'audit')
    print(f'権利・公開の台帳：{len(problems)}問（配信 {len(served)}問・うち権利確認済み {len(served) - audit}問・'
          f'権利確認待ちの暫定配信 {audit}問、非公開 {len(problems) - len(served)}問。今日 {L.today}）')


if __name__ == '__main__':
    main()
