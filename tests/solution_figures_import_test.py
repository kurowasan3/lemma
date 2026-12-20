#!/usr/bin/env python3
"""管理表の「解説の図」列の読み取り（tools/xlsx_to_content.py の parse_solution_figures）と、
読み取った結果が JSON Schema（tools/schema/problem.schema.json）に合うこと、取り込みの安全装置が図の消失を見つけることの単体テスト"""
import json
import sys
from pathlib import Path
ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / 'tools'))
import xlsx_to_content as X
import import_xlsx as I
from jsonschema import Draft202012Validator

passed = failed = 0
def ok(c, m):
    global passed, failed
    if c: passed += 1
    else: failed += 1; print('  FAIL ' + m)

P = X.parse_solution_figures
SCHEMA = Draft202012Validator(json.loads((ROOT / 'tools/schema/problem.schema.json').read_text(encoding='utf-8')))
BASE = {'id': 'II-CAL-028', 'schema': 'lemma.problem/1', 'kind': 'written', 'field': 'II-12', 'level': 3,
        'statement': {'tex': 's'}, 'answer': {'tex': 'a'}, 'solutions': [{'id': 'main', 'kind': 'main', 'tex': 'x'}],
        'methods': [], 'tags': [], 'provenance': {}, 'quality': {'status': 'published', 'checks': {}, 'verified': False}}
def schema_errs(figs):
    return [e.message for e in SCHEMA.iter_errors({**BASE, 'solution_figures': figs})]
def fails(raw, word, msg):
    try:
        P(raw)
    except X.ImportFailure as e:
        ok(word in str(e), f'{msg}（メッセージ：{e}）')
        return
    ok(False, f'{msg}（取り込みが止まらない）')

# ---- 空
ok(P(None) is None and P('') is None and P('  \n ') is None, '空なら None')

# ---- グラフ（仕様書 §2 の例）
PLOT = """図：共通接線
種類：グラフ
置き場所：(2) 冒頭
見出し：共通接線と囲まれた部分
説明：$C_1$，$C_2$ と接線 $l$ で囲まれた部分
代替：放物線 y=x^2 と y=x^2-4x+8 が x=2 で交わり，直線 y=2x-1 が接する
範囲：x -1..4, y -2..10
y=x^2
y=x^2-4x+8
y=2x-1
2x-1<=y<=x^2, 1<=x<=2
2x-1<=y<=x^2-4x+8, 2<=x<=3
段階：1,2 | 2つの放物線
段階：3 | 共通接線 l
段階：4,5 | 囲まれた部分"""
f = P(PLOT)
ok(len(f) == 1 and f[0]['id'] == '共通接線' and f[0]['type'] == 'plot', 'グラフの図を1つ読む（名前が識別子）')
ok(f[0]['place'] == {'part': '(2)', 'at': 'start'}, '置き場所：(2) 冒頭')
ok(f[0]['mode'] == '2d' and len(f[0]['exprs']) == 5 and f[0]['exprs'][3] == '2x-1<=y<=x^2, 1<=x<=2', '式の行を順に読む（既定のモードは平面）')
ok(f[0]['view'] == [-1, 4, -2, 10], '範囲を読む')
ok(f[0]['steps'] == [{'show': [0, 1], 'text': '2つの放物線'}, {'show': [2], 'text': '共通接線 l'}, {'show': [3, 4], 'text': '囲まれた部分'}],
   '段階の番号を1始まりから0始まりに直す')
ok(f[0]['caption'].startswith('$C_1$') and 'alt' in f[0] and 'fallback' not in f[0], '説明・代替を読む（代わりの文は省略できる）')
ok(schema_errs(f) == [], 'グラフの図が Schema に合う')

# ---- スライダー・複素数平面・置き場所の別表記
g = P("図：m\n種類：グラフ\n置き場所：（3） 末尾\n説明：c\n代替：a\n範囲：x -3..3, y -1..3\nスライダー：m -3..3, 刻み 0.05, 初期 1\n(x-m)^2+y^2=m^2+4\ny=mx+2")
ok(g[0]['place'] == {'part': '(3)', 'at': 'end'} and g[0]['params'] == {'m': {'min': -3, 'max': 3, 'step': 0.05, 'init': 1}},
   'スライダー・全角の括弧の置き場所')
ok(schema_errs(g) == [], 'スライダー付きの図が Schema に合う')
h = P("図：全体\n種類：グラフ\n置き場所：全体 末尾\nモード：複素数平面\n説明：c\n代替：a\n範囲：x -2..2, y -2..2\n|z|=1")
ok(h[0]['place'] == {'part': '', 'at': 'end'} and h[0]['mode'] == 'complex', '置き場所「全体」は空文字、複素数平面')
k = P("図：別\n種類：グラフ\n置き場所：別解 冒頭\n説明：c\n代替：a\n代わりの文：図の代わりの文\n範囲：x -1..1, y -1..1\ny=x")
ok(k[0]['place']['part'] == '別解' and k[0]['fallback'] == '図の代わりの文', '別解・代わりの文')

# ---- 図形（仕様書 §2 の例＋各要素）
GEOM = """図：垂線の足
種類：図形
置き場所：(1) 冒頭
説明：B から AC に下ろした垂線 BD
代替：三角形 ABC と，B から辺 AC に下ろした垂線 BD。D で直角
点：A 0 0 ; B 4.5 3.969 ; C 5 0 ; D 4.5 0
点：O 1/2 -1/4
多角形：A B C
線分：B D 補助 #垂線
直角：B D A
印：D
直線：A C
円：O 半径 3/2
円：A 通る D
弧：A D B 時計
角：B A C 本数 2 文字 θ
文字：D 下 D
長さ：A C 5
多角形：A B D 塗り 強調
段階：1 | 三角形
段階：#垂線,3 | 垂線と直角"""
q = P(GEOM)[0]
ok(q['type'] == 'geom' and q['points']['B'] == [4.5, 3.969] and q['points']['O'] == [0.5, -0.25], '点（小数・分数）を読む')
ks = [it['k'] for it in q['items']]
ok(ks == ['polygon', 'segment', 'right', 'point', 'line', 'circle', 'circle', 'arc', 'angle', 'label', 'len', 'polygon'], '要素を順に読む')
it = q['items']
ok(it[1] == {'k': 'segment', 'p': ['B', 'D'], 'style': 'aux', 'id': '垂線'}, '線分：補助・#名前')
ok(it[5] == {'k': 'circle', 'c': 'O', 'r': 1.5} and it[6] == {'k': 'circle', 'c': 'A', 'through': 'D'}, '円：半径（分数）・通る点')
ok(it[7] == {'k': 'arc', 'c': 'A', 'from': 'D', 'to': 'B', 'dir': 'cw'}, '弧：時計回り')
ok(it[8] == {'k': 'angle', 'p': ['B', 'A', 'C'], 'n': 2, 'label': 'θ'}, '角：本数・文字')
ok(it[9] == {'k': 'label', 'at': 'D', 'pos': 's', 'text': 'D'} and it[10] == {'k': 'len', 'p': ['A', 'C'], 'text': '5'}, '文字（向き）・長さ')
ok(it[11] == {'k': 'polygon', 'p': ['A', 'B', 'D'], 'fill': True, 'style': 'hl'}, '多角形：塗り・強調')
ok(q['steps'] == [{'show': [0], 'text': '三角形'}, {'show': ['垂線', 2], 'text': '垂線と直角'}], '段階：#名前と番号')
ok(schema_errs([q]) == [], '図形の図が Schema に合う')

# ---- 複数の図
two = P(PLOT + "\n---\n" + GEOM)
ok([x['id'] for x in two] == ['共通接線', '垂線の足'], '「---」で区切った2つの図')
ok(schema_errs(two) == [], '2つの図が Schema に合う')

# ---- 書式の誤り（取り込みを止める）
fails("種類：グラフ\n置き場所：(1) 冒頭\n説明：c\n代替：a\ny=x", '図：名前', '「図：名前」が無い')
fails("図：a b\n種類：グラフ", '使えません', '名前に空白')
fails("図：x\n置き場所：(1) 冒頭\n説明：c\n代替：a\ny=x", '種類', '種類が無い')
fails("図：x\n種類：表\n置き場所：(1) 冒頭", '種類「表」', '未知の種類')
fails("図：x\n種類：グラフ\n説明：c\n代替：a\ny=x", '置き場所', '置き場所が無い')
fails("図：x\n種類：グラフ\n置き場所：(1) 真ん中\n説明：c\n代替：a\ny=x", '置き場所', '置き場所の位置が読めない')
fails("図：x\n種類：グラフ\n置き場所：問1 冒頭\n説明：c\n代替：a\ny=x", '小問', '置き場所の小問が読めない')
fails("図：x\n種類：グラフ\n置き場所：(1) 冒頭\n代替：a\ny=x", '説明', '説明が無い')
fails("図：x\n種類：グラフ\n置き場所：(1) 冒頭\n説明：c\ny=x", '代替', '代替が無い')
fails("図：x\n種類：グラフ\n置き場所：(1) 冒頭\n説明：c\n代替：a\n範囲：x 3..1, y 0..1\ny=x", '範囲', '範囲が逆')
fails("図：x\n種類：グラフ\n置き場所：(1) 冒頭\n説明：c\n代替：a\nモード：空間\ny=x", 'モード', '空間は第1版で使えない')
fails("図：x\n種類：グラフ\n置き場所：(1) 冒頭\n説明：c\n代替：a\nスライダー：s -1..1\ny=sx", 'スライダー', 'スライダーの刻み・初期値が無い')
fails("図：x\n種類：グラフ\n置き場所：(1) 冒頭\n説明：c\n代替：a\nスライダー：s -1..1, 刻み 0.1, 初期 0\nスライダー：s -2..2, 刻み 0.1, 初期 0\ny=sx", '2回', 'スライダーの文字の重なり')
fails("図：x\n種類：グラフ\n置き場所：(1) 冒頭\n説明：c\n代替：a\n段階：1 2\ny=x", '段階', '段階の区切り | が無い')
fails("図：x\n種類：グラフ\n置き場所：(1) 冒頭\n説明：c\n代替：a\n段階：0 | t\ny=x", '番号', '段階の番号 0（1始まり）')
fails("図：x\n種類：グラフ\n置き場所：(1) 冒頭\n説明：c\n代替：a", '式が1つも', 'グラフに式が無い')
fails("図：x\n種類：グラフ\n置き場所：(1) 冒頭\n説明：c\n代替：a\n点：A 0 0\ny=x", '図形の要素', 'グラフに図形の要素')
fails("図：x\n種類：図形\n置き場所：(1) 冒頭\n説明：c\n代替：a\n点：A 0 0\ny=x", '読めない行', '図形に式の行')
fails("図：x\n種類：図形\n置き場所：(1) 冒頭\n説明：c\n代替：a\nスライダー：s -1..1, 刻み 0.1, 初期 0\n点：A 0 0\n印：A", 'スライダー', '図形にスライダー')
fails("図：x\n種類：図形\n置き場所：(1) 冒頭\n説明：c\n代替：a\n点：A 0\n印：A", '名前 x y', '点の座標が1つ')
fails("図：x\n種類：図形\n置き場所：(1) 冒頭\n説明：c\n代替：a\n点：A 0 sqrt(2)\n印：A", '数として読めません', '座標に式（第1版は数だけ）')
fails("図：x\n種類：図形\n置き場所：(1) 冒頭\n説明：c\n代替：a\n点：A 0 0 ; A 1 1\n印：A", '2回', '点の名前の重なり')
fails("図：x\n種類：図形\n置き場所：(1) 冒頭\n説明：c\n代替：a\n点：A 0 0 ; B 1 0\n線分：A", '線分', '線分の点が1つ')
fails("図：x\n種類：図形\n置き場所：(1) 冒頭\n説明：c\n代替：a\n点：A 0 0 ; B 1 0\n多角形：A B", '3点以上', '多角形が2点')
fails("図：x\n種類：図形\n置き場所：(1) 冒頭\n説明：c\n代替：a\n点：A 0 0\n円：A 直径 2", '円', '円の書き方の誤り')
fails("図：x\n種類：図形\n置き場所：(1) 冒頭\n説明：c\n代替：a\n点：A 0 0 ; B 1 0 ; C 0 1\n角：B A C 本数 4", '本数', '角の本数が 4')
fails("図：x\n種類：図形\n置き場所：(1) 冒頭\n説明：c\n代替：a\n点：A 0 0\n文字：A 斜め x", '向き', '文字の向きが読めない')
fails(PLOT + "\n---\n" + PLOT, '重なって', '図の名前の重なり')
fails("図：x\n種類：グラフ\n置き場所：(1) 冒頭\n説明：c\n代替：a\n代わりの文：\ny=x", '中身が空', '代わりの文が空')
fails("図：x\n種類：グラフ\n置き場所：(1) 冒頭\n見出し：\n説明：c\n代替：a\ny=x", '中身が空', '見出しが空')
fails("図：x\n種類：グラフ\n置き場所：(1) 冒頭\n説明：\n代替：a\ny=x", '中身が空', '説明が空')
ok(schema_errs([{**P(PLOT)[0], 'fallback': ''}]) != [], 'Schema：代わりの文の空文字は不正（取り込み・点検と一致）')

# ---- Schema：種類と欄の組み合わせ・要素の欄（意味の点検は tests/solution_figures.test.mjs）
pf, gf = f[0], q
bad = lambda d: schema_errs([d]) != []
ok(bad({**pf, 'points': {'A': [0, 0]}}), 'グラフに points は不正')
ok(bad({**gf, 'exprs': ['y=x']}), '図形に exprs は不正')
ok(bad({**gf, 'params': {}}), '図形に params は不正')
ok(bad({k: v for k, v in pf.items() if k != 'view'}), 'グラフに view が無いのは不正')
ok(not bad({k: v for k, v in gf.items() if k != 'view'}), '図形は view を省略できる')
ok(bad({k: v for k, v in pf.items() if k != 'alt'}), 'alt が無いのは不正')
ok(bad({**gf, 'items': [{'k': 'circle', 'c': 'A', 'r': 1, 'through': 'D'}]}), '円に半径と通る点の両方は不正')
ok(bad({**gf, 'items': [{'k': 'circle', 'c': 'A'}]}), '円に半径も通る点も無いのは不正')
ok(bad({**gf, 'items': [{'k': 'segment', 'p': ['A', 'B'], 'r': 1}]}), '線分に r は不正')
ok(bad({**gf, 'items': [{'k': 'segment', 'p': ['A', 'B', 'C']}]}), '線分に3点は不正')
ok(bad({**gf, 'items': [{'k': 'star', 'p': 'A'}]}), '未知の要素は不正')
ok(bad({**gf, 'points': {'1A': [0, 0]}}), '数字で始まる点の名前は不正')
ok(bad({**pf, 'mode': '3d'}), '第1版は空間のグラフを使わない')
ok(bad({**pf, 'steps': [{'show': [0], 'text': 'ひとつ'}]}), '段階が1つだけは不正')
ok(bad({**pf, 'place': {'part': '(2)', 'at': 'middle'}}), '置き場所の位置は start・end だけ')
ok(bad({**pf, 'type': 'geom'}), 'type と欄が食い違うと不正')

# ---- 取り込みの安全装置：図の列の無い古い管理表で図が消えるのを見つける（compare_problems は項目を問わない）
old = {'A': {'id': 'A', 'solution_figures': f}, 'B': {'id': 'B'}}
new = {'A': {'id': 'A'}, 'B': {'id': 'B'}}
gone, lost, changed = I.compare_problems(old, new)
ok(lost == [('A', ['solution_figures'])] and changed == ['A'], '解説の図が消える取り込みを見つける')

# ---- 列の見出し
ok(X.HEADERS.get('解説の図') == 'solution_figures', '列の見出し「解説の図」')

print(f'solution_figures_import: {passed} OK' + (f', {failed} NG' if failed else ''))
sys.exit(1 if failed else 0)
