// 解説の図（solution_figures）の意味の点検（tools/solution_figures_check.mjs）
//   node tests/solution_figures.test.mjs
import path from 'path';
import { execFileSync } from 'child_process';
import { fileURLToPath } from 'url';
import { checkProblem, partsOf, renderSolutions, RESERVED } from '../tools/solution_figures_check.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log('  FAIL ' + m); } };
const clone = (o) => JSON.parse(JSON.stringify(o));

// 解説：(1)(2) と別解のある解説を、データを作るときと同じ変換で HTML にする
const SOL = '(1) 接線を求める．\n\n(2) 面積を求める．\n\n\\textbf{別解} 積分の公式を使う．';
const html = renderSolutions({ p: SOL, none: '小問の無い解説．' });
ok([...partsOf(html.p)].join(',') === ',(1),(2),別解', '置ける節：全体・(1)・(2)・別解');
ok([...partsOf(html.none)].join(',') === '', '小問の無い解説は全体だけ');

const PLOT = {
  id: '共通接線', type: 'plot', place: { part: '(2)', at: 'start' }, caption: 'c', alt: 'a', mode: '2d', view: [-1, 4, -2, 10],
  exprs: ['y=x^2', 'y=x^2-4x+8', 'y=2x-1', '2x-1<=y<=x^2, 1<=x<=2', '2x-1<=y<=x^2-4x+8, 2<=x<=3'],
  steps: [{ show: [0, 1], text: '放物線' }, { show: [2], text: '接線' }, { show: [3, 4], text: '面積' }],
};
const GEOM = {
  id: '垂線の足', type: 'geom', place: { part: '(1)', at: 'end' }, caption: 'c', alt: 'a',
  points: { A: [0, 0], B: [4.5, 3.969], C: [5, 0], D: [4.5, 0], O: [0.5, -0.25] },
  items: [
    { k: 'polygon', p: ['A', 'B', 'C'] }, { k: 'segment', p: ['B', 'D'], style: 'aux', id: '垂線' }, { k: 'right', p: ['B', 'D', 'A'] },
    { k: 'point', p: 'D' }, { k: 'line', p: ['A', 'C'] }, { k: 'circle', c: 'O', r: 1.5 }, { k: 'circle', c: 'A', through: 'D' },
    { k: 'arc', c: 'A', from: 'D', to: 'B', dir: 'cw' }, { k: 'angle', p: ['B', 'A', 'C'], n: 2, label: 'θ' },
    { k: 'label', at: 'D', pos: 's', text: 'D' }, { k: 'len', p: ['A', 'C'], text: '5' },
  ],
  steps: [{ show: [0], text: '三角形' }, { show: ['垂線', 2], text: '垂線と直角' }],
};
const prob = (figs, sol = html.p) => checkProblem({ id: 'T-1', solution_figures: figs }, sol);
const errOf = (fig, word, msg, sol) => {
  const e = prob([fig], sol);
  ok(e.some(x => x.includes(word)), `${msg}（誤り：${e.join(' / ') || 'なし'}）`);
};

// ---- 正しい図は誤り 0
ok(prob([PLOT]).length === 0, `正しいグラフの図は誤り 0（${prob([PLOT]).join(' / ')}）`);
ok(prob([GEOM]).length === 0, `正しい図形の図は誤り 0（${prob([GEOM]).join(' / ')}）`);
ok(prob([PLOT, GEOM]).length === 0, '2つの図（同じ問題）も誤り 0');
ok(checkProblem({ id: 'T-0' }, html.p).length === 0, '解説の図の無い問題は点検しない（今までの問題）');
const slider = { ...clone(PLOT), id: 's', exprs: ['(x-m)^2+y^2=m^2+4', 'y=mx+2', '(-m/(m^2+1),(m^2+2)/(m^2+1))'], steps: undefined,
  params: { m: { min: -3, max: 3, step: 0.05, init: 1 } } };
delete slider.steps;
ok(prob([slider]).length === 0, `スライダー付きの図（文字 m）は誤り 0（${prob([slider]).join(' / ')}）`);
const cpx = { ...clone(PLOT), id: 'cz', mode: 'complex', exprs: ['|z|=1', '|z-1|<=1'], steps: undefined };
delete cpx.steps;
ok(prob([cpx]).length === 0, `複素数平面の図は誤り 0（${prob([cpx]).join(' / ')}）`);

// ---- 共通
errOf({ ...clone(PLOT), place: { part: '(3)', at: 'start' } }, '置き場所の節「(3)」', '解説に無い小問への置き場所');
errOf({ ...clone(PLOT), place: { part: '別解', at: 'start' } }, '置き場所の節「別解」', '別解の無い解説への置き場所', html.none);
ok(prob([{ ...clone(PLOT), place: { part: '', at: 'end' } }], html.none).length === 0, '全体への置き場所はどの解説でも使える');
{
  const e = prob([clone(PLOT), clone(PLOT)]);
  ok(e.some(x => x.includes('図の名前が重なって')), '図の名前の重なり');
}
errOf({ ...clone(PLOT), view: [1, 0, 0, 1] }, '表示範囲', '表示範囲が逆');
errOf({ ...clone(PLOT), alt: '$y=x^2$ のグラフ' }, '代替テキスト', '代替テキストに数式');
errOf({ ...clone(PLOT), type: 'bar' }, '種類「bar」', '未知の種類');
errOf({ ...clone(PLOT), fallback: '' }, 'fallback が空', '代わりの文が空（書かないなら欄ごと省く）');
errOf({ ...clone(PLOT), title: '  ' }, 'title が空', '見出しが空白だけ');
errOf({ ...clone(PLOT), caption: '' }, 'caption が空', '説明が空');
errOf({ ...clone(PLOT), points: { A: [0, 0] } }, 'points', 'グラフに図形の欄');
errOf({ ...clone(GEOM), exprs: ['y=x'] }, 'exprs', '図形にグラフの欄');

// ---- グラフ：式・スライダー
errOf({ ...clone(PLOT), exprs: ['y=x^2', 'y=('], steps: undefined }, '式 2「y=(」を読めません', '読めない式');
errOf({ ...clone(PLOT), exprs: ['y=ax+1'], steps: undefined }, '文字「a」のスライダーがありません', '式の文字にスライダーが無い');
errOf({ ...clone(PLOT), exprs: ['y=x'], steps: undefined, params: { a: { min: 0, max: 1, step: 0.1, init: 0 } } }, 'どの式にも出てきません', '使われないスライダー');
for (const r of RESERVED['2d']) {
  errOf({ ...clone(PLOT), exprs: ['y=x'], steps: undefined, params: { [r]: { min: 0, max: 1, step: 0.1, init: 0 } } }, '予約文字', `予約文字 ${r} のスライダー`);
}
errOf({ ...clone(cpx), exprs: ['|z|=1'], params: { z: { min: 0, max: 1, step: 0.1, init: 0 } } }, '予約文字', '複素数平面で z のスライダー');
const sp = (p) => ({ ...clone(PLOT), exprs: ['y=ax'], steps: undefined, params: { a: p } });
errOf(sp({ min: 1, max: 1, step: 0.1, init: 1 }), '最小', '最小＝最大');
errOf(sp({ min: 0, max: 1, step: 0, init: 0 }), '刻み', '刻み 0');
errOf(sp({ min: 0, max: 1000, step: 0.1, init: 0 }), '細かすぎ', '段が多すぎる');
errOf(sp({ min: 0, max: 1, step: 0.1, init: 2 }), '初期値', '初期値が範囲の外');
errOf(sp({ min: 0, max: 1, step: 0.05, init: 0.03 }), '目盛り', '初期値が刻みの目盛りにのらない');
errOf(sp({ min: -3, max: 3, step: 0.5, init: 0.25 }), '目盛り', '初期値が刻みの目盛りにのらない（負の最小）');
ok(prob([sp({ min: 0, max: 1, step: 0.1, init: 0.3 })]).length === 0, '小数の刻み（0.1 の 3 倍）は目盛りにのる（誤差を見込む）');
ok(prob([sp({ min: -3, max: 3, step: 0.05, init: -2.95 })]).length === 0, '負の最小からの目盛り');

// ---- 図形：点の参照・要素の数・退化・直角
const gWith = (items, points) => ({ ...clone(GEOM), items, steps: undefined, ...(points ? { points } : {}) });
errOf(gWith([{ k: 'segment', p: ['A', 'Z'] }]), '点「Z」が定義されていません', '未定義の点（線分）');
errOf(gWith([{ k: 'label', at: 'Q', text: 'Q', pos: 'n' }]), '点「Q」が定義されていません', '未定義の点（文字）');
errOf(gWith([{ k: 'circle', c: 'A', through: 'Z' }]), '点「Z」', '未定義の点（円の通る点）');
errOf(gWith([{ k: 'arc', c: 'A', from: 'B', to: 'Z' }]), '点「Z」', '未定義の点（弧）');
errOf(gWith([{ k: 'segment', p: ['A', 'B', 'C'] }]), '点の数が 2', '線分の点の数');
errOf(gWith([{ k: 'right', p: ['A', 'B'] }]), '点の数が 3', '直角の点の数');
errOf(gWith([{ k: 'polygon', p: ['A', 'B'] }]), '3点以上', '多角形の点の数');
errOf(gWith([{ k: 'segment', p: ['A', 'E'] }], { ...GEOM.points, E: [0, 0] }), '長さ 0', '長さ 0 の線分');
errOf(gWith([{ k: 'polygon', p: ['A', 'B', 'E'] }], { ...GEOM.points, E: [0, 0] }), '隣り合う点', '多角形で隣り合う点が同じ位置');
errOf(gWith([{ k: 'angle', p: ['A', 'D', 'C'] }]), '一直線上', '一直線上の3点の角');
errOf(gWith([{ k: 'right', p: ['A', 'B', 'C'] }]), '直角ではありません', '直角でない直角の印');
errOf(gWith([{ k: 'right', p: ['B', 'D', 'A'] }], { ...GEOM.points, D: [4.5001, 0] }), '直角ではありません', 'わずかにずれた直角（座標の誤り）を見つける');
errOf(gWith([{ k: 'circle', c: 'A', r: 1, through: 'B' }]), 'どちらか1つ', '円の決め方が2つ');
errOf(gWith([{ k: 'circle', c: 'A', through: 'A' }]), '中心と同じ', '円の通る点が中心');
errOf(gWith([{ k: 'arc', c: 'A', from: 'A', to: 'B' }]), '始点が中心', '弧の始点が中心');
errOf(gWith([{ k: 'label', at: 'A', text: '$x$', pos: 'n' }]), '数式', '図の中の文字に数式');
errOf(gWith([{ k: 'star', p: 'A' }]), '種類「star」', '未知の要素');
errOf(gWith([{ k: 'point', p: 'A', id: 'x' }, { k: 'point', p: 'B', id: 'x' }]), '要素の名前「x」が重なって', '要素の名前の重なり');
errOf(gWith([{ k: 'point', p: 'A' }], { A: [0, NaN] }), '有限の数', '有限でない座標');

// ---- 段階
errOf({ ...clone(PLOT), steps: [{ show: [0], text: 'a' }, { show: [9], text: 'b' }] }, '番号 10 の式はありません', '段階：グラフの式の番号が範囲外');
errOf({ ...clone(PLOT), steps: [{ show: [0], text: 'a' }, { show: ['名前'], text: 'b' }] }, 'グラフでは番号で指定', '段階：グラフで名前を使う');
errOf({ ...clone(GEOM), steps: [{ show: [0], text: 'a' }, { show: ['無い'], text: 'b' }] }, '「無い」という名前の要素はありません', '段階：未定義の要素名');
errOf({ ...clone(PLOT), steps: [{ show: [0, 1], text: 'a' }, { show: [1], text: 'b' }] }, '同じものが2つの段階', '段階：同じ式を2回');
errOf({ ...clone(GEOM), steps: [{ show: [1], text: 'a' }, { show: ['垂線'], text: 'b' }] }, '同じものが2つの段階', '段階：番号と名前で同じ要素を2回');
errOf({ ...clone(PLOT), steps: [{ show: [0], text: 'a' }] }, '2つ以上', '段階が1つだけ');
errOf({ ...clone(PLOT), steps: [{ show: [], text: 'a' }, { show: [1], text: 'b' }] }, '表示するものがありません', '空の段階');

// ---- 実データ：今は図が1つも無く、点検が通る
{
  const py = (cmd) => execFileSync('node', [path.join(root, cmd)], { encoding: 'utf8' });
  const out = py('tools/solution_figures_check.mjs');
  ok(/図のある問題 0問・図 0個）、誤り 0件/.test(out), `実データの点検が通る（${out.trim()}）`);
}

console.log(`solution_figures: ${pass} OK${fail ? `, ${fail} NG` : ''}`);
if (fail) process.exit(1);
