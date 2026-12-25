#!/usr/bin/env python3
"""validate_new.py で検査した新しい問題（JSON）を、問題管理表に貼り付けられる形の Excel に書き出す。

    python3 tools/new_to_xlsx.py new.json [new2.json …] out.xlsx

- シート「問題一覧」に、管理表と同じ見出し（import_xlsx.HEADERS の順）で1問1行。管理表へは行をそのまま貼る。
- ID は分野ごとの接頭辞（例：数II 微分法・積分法 → II-CAL）で、ID の台帳（tests/golden/ids.txt・hidden.txt）に
  ある番号の次から振る。管理表に台帳に無い行（取り込みで飛ばした行など）があると重なることがあるので、
  貼る前に管理表で同じ ID が無いことを確かめる（重なると取り込みで2件目が無視される）。
  台帳は取り込みのあと audit_data.py --write-golden で更新される。まだ取り込んでいない書き出しが別にあると、
  次の書き出しが同じ番号を振るので、まとめて入れる下書きは1回の実行に全部渡す（番号が続けて振られる）。
- 作成方法は「独自作成」、メモに下書きの名前（tid）。参考元・検証の列・検証済みは空にする（人が確かめてから書く）。
- 入力の JSON・管理表・content/・data/ は変えない。先に validate_new.py で検査しておくこと。
"""
import collections
import datetime
import json
import re
import sys
from pathlib import Path

TOOLS = Path(__file__).resolve().parent
ROOT = TOOLS.parent
sys.path.insert(0, str(TOOLS))
try:
    import openpyxl
except ImportError:
    sys.exit('openpyxl が必要です： pip3 install openpyxl')
from import_xlsx import HEADERS  # noqa: E402

REQUIRED = ('subject', 'field', 'level', 'theme', 'q', 'answer', 'solution', 'input')
ID_RE = re.compile(r'^(.+)-(\d+)$')


def id_prefixes(root):
    """(科目, 分野) → 分野キー、分野キー → ID の接頭辞（その分野の問題で最も多いもの）"""
    idx = json.loads((root / 'data' / 'index.json').read_text(encoding='utf-8'))
    keys = {(f['subject'], f['name']): f['key'] for f in idx['fields']}
    seen = collections.defaultdict(collections.Counter)
    for p in idx['problems']:
        m = ID_RE.match(p['id'])
        if m:
            seen[p['f']][m.group(1)] += 1
    return keys, {k: c.most_common(1)[0][0] for k, c in seen.items()}


def last_numbers(root):
    """台帳（表示する ID・隠した ID）にある、接頭辞ごとの最大の番号"""
    last = {}
    for name in ('ids.txt', 'hidden.txt'):
        path = root / 'tests' / 'golden' / name
        if not path.exists():
            continue
        for line in path.read_text(encoding='utf-8').split():
            m = ID_RE.match(line.strip())
            if m:
                last[m.group(1)] = max(last.get(m.group(1), 0), int(m.group(2)))
    return last


def build(items, root=ROOT, today=None):
    """見出しと行（管理表の列の順）を返す。分野が分からない・必須の項目が無いときは ValueError"""
    keys, prefix = id_prefixes(root)
    last = last_numbers(root)
    today = today or datetime.date.today().isoformat()
    rows, ids = [], []
    for i, it in enumerate(items):
        name = it.get('tid') or str(i + 1)
        missing = [k for k in REQUIRED if it.get(k) in (None, '')]
        if missing:
            raise ValueError(f'{name}: 必須の項目がありません：{", ".join(missing)}')
        key = keys.get((it['subject'], it['field']))
        if key not in prefix:
            raise ValueError(f'{name}: 科目と分野「{it["subject"]}・{it["field"]}」の ID の接頭辞が分かりません')
        p = prefix[key]
        last[p] = last.get(p, 0) + 1
        pid = f'{p}-{last[p]:03d}'
        ids.append(pid)
        rec = {
            'id': pid, 'date': today, 'subject': it['subject'], 'field': it['field'], 'theme': it['theme'],
            'level': int(it['level']), 'minutes': it.get('minutes'), 'q': it['q'], 'answer': it['answer'],
            'solution': it['solution'], 'idea': it.get('idea', ''), 'source': '', 'method': '独自作成',
            'v1': '', 'v2': '', 'v3': '', 'verified': '', 'tags': it.get('tags', ''),
            'memo': f'下書き {it["tid"]}' if it.get('tid') else '', 'input': it['input'],
        }
        rows.append([rec[v] for v in HEADERS.values()])
    return list(HEADERS.keys()), rows, ids


def main(argv):
    if len(argv) < 3:
        sys.exit(__doc__)
    items = []
    for src in argv[1:-1]:
        items.extend(json.loads(Path(src).read_text(encoding='utf-8')))
    try:
        head, rows, ids = build(items)
    except ValueError as e:
        sys.exit(str(e))
    wb = openpyxl.Workbook()
    ws = wb.active
    ws.title = '問題一覧'
    ws.append(head)
    for r in rows:
        ws.append(r)
    # 「=」で始まる文字は Excel が数式として持ち、取り込み（data_only）で空になる。文字として持たせる
    for row in ws.iter_rows(min_row=2):
        for c in row:
            if isinstance(c.value, str) and c.value.startswith('='):
                c.data_type = 's'
    wb.save(argv[-1])
    print(f'{len(rows)}問を書き出しました：{argv[-1]}（ID {ids[0]} 〜 {ids[-1]}）' if ids else '問題がありません')
    print('貼る前に、管理表に同じ ID が無いことを確かめてください。')


if __name__ == '__main__':
    main(sys.argv)
